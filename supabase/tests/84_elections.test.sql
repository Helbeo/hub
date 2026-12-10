-- =============================================================================
-- Élections et candidats (migration 32, rubrique « Vos élus ») : lecture par les
-- membres de leur CSE (rubrique active), écritures par les fonctions (admin de son CSE),
-- listes rattachées à une élection du même CSE, candidats rangés, professions de foi
-- (bucket privé par CSE), journal, rubrique suspendue, CSE supprimé.
-- Droits et listes fermées des fonctions : 83_elus.test.sql (même schéma).
-- Tout se passe dans une transaction annulée à la fin.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

insert into platform.org_modules (org_id, module) values (tests.id('a.org'), 'elus'), (tests.id('b.org'), 'elus');
insert into elus.elections (id, org_id, title, first_round) values
  (tests.new_id('a.election'), tests.id('a.org'), 'Élections A', current_date + 60),
  (tests.new_id('b.election'), tests.id('b.org'), 'Élections B', current_date + 60);
insert into elus.candidate_lists (id, org_id, election_id, name) values
  (tests.new_id('a.liste'), tests.id('a.org'), tests.id('a.election'), 'Liste A'),
  (tests.new_id('b.liste'), tests.id('b.org'), tests.id('b.election'), 'Liste B');
insert into elus.candidates (org_id, list_id, position, full_name, mandate) values
  (tests.id('a.org'), tests.id('a.liste'), 1, 'Anne A', 'titulaire'),
  (tests.id('b.org'), tests.id('b.liste'), 1, 'Bob B', 'titulaire');

create function tests.en_tant_que(p_user text, p_sql text) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform tests.login_as(p_user);
  begin
    execute p_sql into r;
  exception when others then
    r := jsonb_build_object('erreur', sqlerrm, 'code', sqlstate);
  end;
  perform tests.logout();
  return r;
end $$;

create function tests.pdf(p_org text) returns text
language sql as $$ select tests.id(p_org)::text || '/' || gen_random_uuid()::text || '.pdf' $$;

grant execute on all functions in schema tests to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Lecture : chacun son CSE
-- -----------------------------------------------------------------------------
select is((select public from storage.buckets where id = 'elus-documents'), false, 'bucket elus-documents : privé');
select is((select allowed_mime_types from storage.buckets where id = 'elus-documents'), array['application/pdf'], 'bucket elus-documents : PDF seulement');

select tests.login_as('a.m1');
select set_eq('select title from elus.elections', array['Élections A'], 'membre A : élections de son CSE seulement');
select set_eq('select name from elus.candidate_lists', array['Liste A'], 'membre A : listes de son CSE seulement');
select set_eq('select full_name from elus.candidates', array['Anne A'], 'membre A : candidats de son CSE seulement');
select tests.logout();

select tests.login_as('nobody');
select is((select count(*)::int from elus.elections) + (select count(*)::int from elus.candidates), 0, 'compte sans CSE : rien');
select tests.logout();

select tests.login_as('super');
select is((select count(*)::int from elus.candidates), 2, 'super-admin : voit les candidats des CSE');
select tests.logout();

select tests.login_anon();
select throws_ok('select count(*) from elus.elections', '42501', null, 'visiteur non connecté : élections inaccessibles');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 2. Élections
-- -----------------------------------------------------------------------------
select is(tests.en_tant_que('a.m1', $$select elus.save_election(null, 'X', current_date, null, null, null)$$)->>'code', '42501', 'membre : création refusée');
select is(tests.en_tant_que('a.admin', $$insert into elus.elections (org_id, title, first_round) values (platform_private.current_org_id(), 'X', current_date) returning jsonb_build_object('id', id)$$)->>'code',
  '42501', 'admin : aucune écriture directe');

create table tests.el as
  select tests.en_tant_que('a.admin', $$select elus.save_election(null, ' Élections du CSE 2027 ', date '2027-03-10', date '2027-03-24', E' Vote électronique.\r\n', ' https://vote.example.fr ')$$) as r;
select ok((select r ? 'id' from tests.el), 'admin A : élection créée');
select is((select concat_ws('|', title, first_round, second_round, description, url, org_id = tests.id('a.org'))
             from elus.elections where id = ((select r from tests.el)->>'id')::uuid),
  'Élections du CSE 2027|2027-03-10|2027-03-24|Vote électronique.|https://vote.example.fr|t', 'textes nettoyés, rattachée au CSE A');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'create_election'), 1, 'journal : création');

select is(tests.en_tant_que('a.admin', $$select elus.save_election(null, ' ', current_date, null, null, null)$$)->>'erreur', 'Donnez un titre à l''élection.', 'titre vide : refusé');
select is(tests.en_tant_que('a.admin', $$select elus.save_election(null, 'X', null, null, null, null)$$)->>'erreur', 'Indiquez la date du premier tour.', 'sans date : refusé');
select is(tests.en_tant_que('a.admin', $$select elus.save_election(null, 'X', date '2027-03-10', date '2027-03-10', null, null)$$)->>'erreur',
  'Le second tour doit avoir lieu après le premier.', 'second tour le même jour : refusé');
select is(tests.en_tant_que('a.admin', $$select elus.save_election(null, 'X', current_date, null, null, 'http://vote.fr')$$)->>'erreur',
  'Le lien doit être une adresse complète commençant par https://', 'lien http : refusé');
select is(tests.en_tant_que('a.admin', format($$select elus.save_election(%L, 'Volée', current_date, null, null, null)$$, tests.id('b.election')))->>'erreur',
  'Élection introuvable.', 'admin A : élection du CSE B introuvable');
select is((select title from elus.elections where id = tests.id('b.election')), 'Élections B', 'élection du CSE B intacte');

-- -----------------------------------------------------------------------------
-- 3. Listes et candidats
-- -----------------------------------------------------------------------------
create table tests.manif as select tests.pdf('a.org') as chemin;
create table tests.liste as
  select tests.en_tant_que('a.admin', format(
    $$select elus.save_candidate_list(null, %L, ' Liste unie ', ' Cadres ', %L::jsonb, %L)$$,
    (select r->>'id' from tests.el),
    '[{"full_name": " Chloé Durand ", "mandate": "titulaire", "job_title": " Logistique "},
      {"full_name": "Marc Petit", "mandate": "suppleant"},
      {"full_name": "Léa Roux", "mandate": "titulaire", "job_title": ""}]',
    (select chemin from tests.manif))) as r;
select ok((select r ? 'id' from tests.liste), 'admin A : liste créée');
select is((select concat_ws('|', name, college, manifesto_path = (select chemin from tests.manif)) from elus.candidate_lists where id = ((select r from tests.liste)->>'id')::uuid),
  'Liste unie|Cadres|t', 'liste nettoyée, profession de foi enregistrée');
select is(
  (select array_agg(mandate || position || ':' || full_name || ':' || coalesce(job_title, '-') order by mandate, position)
     from elus.candidates where list_id = ((select r from tests.liste)->>'id')::uuid),
  array['suppleant1:Marc Petit:-', 'titulaire1:Chloé Durand:Logistique', 'titulaire2:Léa Roux:-'],
  'candidats rangés par candidature, dans l''ordre saisi, nettoyés');

select is(tests.en_tant_que('a.admin', format($$select elus.save_candidate_list(null, %L, 'Pirate', null, '[]', null)$$, tests.id('b.election')))->>'erreur',
  'Élection introuvable.', 'liste dans une élection du CSE B : refusée');
select is(tests.en_tant_que('a.admin', format($$select elus.save_candidate_list(null, %L, 'X', null, '[]', %L)$$, (select r->>'id' from tests.el), tests.pdf('b.org')))->>'erreur',
  'Profession de foi invalide.', 'profession de foi rangée dans le dossier du CSE B : refusée');
select is(tests.en_tant_que('a.admin', format($$select elus.save_candidate_list(null, %L, 'X', null, '[{"full_name": " "}]', null)$$, (select r->>'id' from tests.el)))->>'erreur',
  'Chaque candidat doit avoir un nom.', 'candidat sans nom : refusé');
select is(tests.en_tant_que('a.admin', format($$select elus.save_candidate_list(null, %L, 'X', null, '[{"full_name": "Y", "mandate": "president"}]', null)$$, (select r->>'id' from tests.el)))->>'erreur',
  'Candidature invalide (titulaire ou suppléant).', 'candidature inconnue : refusée');
select is(tests.en_tant_que('a.admin', format($$select elus.save_candidate_list(null, %L, ' ', null, '[]', null)$$, (select r->>'id' from tests.el)))->>'erreur',
  'Indiquez le nom de la liste.', 'liste sans nom : refusée');
select is(tests.en_tant_que('a.m1', format($$select elus.save_candidate_list(null, %L, 'X', null, '[]', null)$$, (select r->>'id' from tests.el)))->>'code',
  '42501', 'membre : création de liste refusée');

-- Modification : candidats remplacés, ancienne profession de foi renvoyée.
create table tests.modif as
  select tests.en_tant_que('a.admin', format($$select elus.save_candidate_list(%L, null, 'Liste unie', null, '[{"full_name": "Chloé Durand", "mandate": "titulaire"}]', null)$$,
    (select r->>'id' from tests.liste))) as r;
select is((select r->>'old_manifesto_path' from tests.modif), (select chemin from tests.manif), 'modification : ancienne profession de foi renvoyée');
select is((select count(*)::int from elus.candidates where list_id = ((select r from tests.liste)->>'id')::uuid), 1, 'candidats remplacés');
select is(tests.en_tant_que('a.admin', format($$select elus.save_candidate_list(%L, null, 'Volée', null, '[]', null)$$, tests.id('b.liste')))->>'erreur',
  'Liste introuvable.', 'admin A : liste du CSE B introuvable');
select is((select count(*)::int from elus.candidates where list_id = tests.id('b.liste')), 1, 'candidats du CSE B intacts');

select throws_ok(
  format($$insert into elus.candidate_lists (org_id, election_id, name) values (%L, %L, 'Mixte')$$, tests.id('a.org'), tests.id('b.election')),
  '23503', null, 'clé composite : une liste du CSE A ne peut pas viser une élection du CSE B');
select throws_ok(
  format($$insert into elus.candidates (org_id, list_id, position, full_name, mandate) values (%L, %L, 9, 'Mixte', 'titulaire')$$, tests.id('a.org'), tests.id('b.liste')),
  '23503', null, 'clé composite : un candidat du CSE A ne peut pas viser une liste du CSE B');

-- Suppression d'une liste puis d'une élection (professions de foi renvoyées).
select is(tests.en_tant_que('a.admin', format($$select elus.delete_candidate_list(%L)$$, tests.id('b.liste')))->>'erreur', 'Liste introuvable.', 'admin A : ne supprime pas une liste du CSE B');
select is(tests.en_tant_que('a.admin', format($$select elus.delete_candidate_list(%L)$$, tests.id('a.liste')))->>'id', tests.id('a.liste')::text, 'admin A : supprime une liste');
select is((select count(*)::int from elus.candidates where list_id = tests.id('a.liste')), 0, 'liste supprimée : ses candidats aussi');

create table tests.manif2 as select tests.pdf('a.org') as chemin;
select ok(tests.en_tant_que('a.admin', format($$select elus.save_candidate_list(%L, null, 'Liste unie', null, '[]', %L)$$,
  (select r->>'id' from tests.liste), (select chemin from tests.manif2))) ? 'id', 'nouvelle profession de foi');
select is(tests.en_tant_que('a.admin', format($$select elus.delete_election(%L)$$, tests.id('b.election')))->>'erreur', 'Élection introuvable.', 'admin A : ne supprime pas une élection du CSE B');
select is(tests.en_tant_que('a.admin', format($$select elus.delete_election(%L)$$, (select r->>'id' from tests.el)))->'files',
  jsonb_build_array((select chemin from tests.manif2)), 'suppression de l''élection : professions de foi renvoyées');
select is((select count(*)::int from elus.candidate_lists where election_id = ((select r from tests.el)->>'id')::uuid), 0, 'élection supprimée : ses listes aussi');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action in ('delete_election', 'delete_candidate_list')), 2, 'journal : suppressions');

-- -----------------------------------------------------------------------------
-- 4. Professions de foi : bucket privé, dossier du CSE
-- -----------------------------------------------------------------------------
insert into storage.objects (bucket_id, name) values
  ('elus-documents', tests.id('a.org')::text || '/a.pdf'),
  ('elus-documents', tests.id('b.org')::text || '/b.pdf');
select tests.login_as('a.m1');
select is((select count(*)::int from storage.objects where bucket_id = 'elus-documents'), 1, 'membre A : documents de son CSE seulement');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('elus-documents', %L)$$, tests.id('a.org')::text || '/x.pdf'), '42501', null, 'membre A : dépôt refusé');
select tests.logout();
select tests.login_as('a.admin');
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('elus-documents', %L)$$, tests.id('a.org')::text || '/admin.pdf'), 'admin A : dépôt dans son dossier');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('elus-documents', %L)$$, tests.id('b.org')::text || '/pirate.pdf'), '42501', null, 'admin A : dépôt chez le CSE B refusé');
select tests.logout();
select tests.login_as('super');
select is((select count(*)::int from storage.objects where bucket_id = 'elus-documents'), 3, 'super-admin : voit les documents (nettoyage d''un client supprimé)');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 5. Rubrique suspendue, CSE supprimé
-- -----------------------------------------------------------------------------
update platform.org_modules set disabled_at = now() where org_id = tests.id('b.org') and module = 'elus';
select tests.login_as('b.admin');
select is((select count(*)::int from elus.elections) + (select count(*)::int from elus.candidates), 0, 'rubrique suspendue : rien de lisible');
select is((select count(*)::int from storage.objects where bucket_id = 'elus-documents'), 0, 'rubrique suspendue : documents illisibles');
select tests.logout();
select is(tests.en_tant_que('b.admin', $$select elus.save_election(null, 'X', current_date, null, null, null)$$)->>'code', '42501', 'rubrique suspendue : création refusée');

delete from platform.organizations where id = tests.id('b.org');
select is((select count(*)::int from elus.elections where org_id = tests.id('b.org'))
          + (select count(*)::int from elus.candidate_lists where org_id = tests.id('b.org'))
          + (select count(*)::int from elus.candidates where org_id = tests.id('b.org')), 0, 'CSE supprimé : élections, listes et candidats supprimés');

select * from finish();
rollback;
