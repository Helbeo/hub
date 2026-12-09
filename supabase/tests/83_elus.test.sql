-- =============================================================================
-- Rubrique « Vos élus » (migration 29) : droits (listes fermées), lecture par les
-- membres de leur CSE quand la rubrique est active, écritures par les fonctions
-- (admin de son CSE, rubrique active), commissions (membres du même CSE, un seul
-- président), contact du CSE, photos (bucket privé par CSE), journal, rubrique
-- suspendue, départ d'un membre, suppression du CSE.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- Jeu d'essai : celui du socle (fixtures/platform.psql), elus actif sur a et b.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- Jeu d'essai (en postgres, sans RLS) : rubrique active sur a et b, un élu, une
-- commission et un contact par CSE.
-- -----------------------------------------------------------------------------
insert into platform.org_modules (org_id, module) values (tests.id('a.org'), 'elus'), (tests.id('b.org'), 'elus');
insert into elus.representatives (id, org_id, full_name, mandate, office, created_by) values
  (tests.new_id('a.elu'), tests.id('a.org'), 'Alice Martin', 'titulaire', 'Secrétaire', tests.id('a.admin')),
  (tests.new_id('b.elu'), tests.id('b.org'), 'Bruno Petit', 'titulaire', 'Trésorier', tests.id('b.admin'));
insert into elus.commissions (id, org_id, name) values
  (tests.new_id('a.com'), tests.id('a.org'), 'Restauration'),
  (tests.new_id('b.com'), tests.id('b.org'), 'Loisirs');
insert into elus.commission_members (commission_id, representative_id, org_id, is_chair) values
  (tests.id('a.com'), tests.id('a.elu'), tests.id('a.org'), true),
  (tests.id('b.com'), tests.id('b.elu'), tests.id('b.org'), true);
insert into elus.contacts (org_id, email) values (tests.id('a.org'), 'cse@a.test'), (tests.id('b.org'), 'cse@b.test');

-- Appel d'une fonction en tant que p_user : réponse, ou {"erreur": message, "code": sqlstate}.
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

-- Fonctions du schéma elus qu'un rôle peut exécuter.
create function tests.elus_functions(p_role text) returns text[]
language sql stable as $$
  select coalesce(array_agg(p.proname::text order by p.proname), '{}')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'elus' and has_function_privilege(p_role, p.oid, 'EXECUTE')
$$;

-- Tables du schéma elus où un rôle a un droit (lecture ou écriture, table ou colonne).
create function tests.elus_tables(p_role text, p_write boolean) returns text[]
language sql stable as $$
  select coalesce(array_agg(c.relname::text order by c.relname), '{}')
    from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'elus' and c.relkind in ('r', 'p', 'v', 'm')
     and case when p_write
              then has_table_privilege(p_role, c.oid, 'INSERT') or has_table_privilege(p_role, c.oid, 'DELETE')
                   or has_any_column_privilege(p_role, c.oid, 'UPDATE') or has_any_column_privilege(p_role, c.oid, 'INSERT')
              else has_any_column_privilege(p_role, c.oid, 'SELECT') end
$$;

-- Photo d'essai dans le dossier d'un CSE.
create function tests.photo(p_org text) returns text
language sql as $$ select tests.id(p_org)::text || '/' || gen_random_uuid()::text || '.jpg' $$;

grant execute on all functions in schema tests to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Catalogue, droits (listes fermées), RLS
-- -----------------------------------------------------------------------------
select is((select name from platform.modules where code = 'elus'), 'Élus', 'catalogue du socle : elus');

select is(tests.elus_tables('anon', false), '{}'::text[], 'anon : aucune table lisible');
select is(tests.elus_tables('anon', true), '{}'::text[], 'anon : aucune écriture');
select is(tests.elus_tables('authenticated', false), array['candidate_lists', 'candidates', 'commission_members', 'commissions', 'contacts', 'elections', 'representatives'],
  'authenticated : les tables en lecture (élus, commissions, contact, élections)');
select is(tests.elus_tables('authenticated', true), '{}'::text[], 'authenticated : aucune écriture directe');
select is(tests.elus_tables('service_role', false), '{}'::text[], 'service_role : aucune lecture directe');
select is(tests.elus_tables('service_role', true), '{}'::text[], 'service_role : aucune écriture directe');

select is(tests.elus_functions('anon'), '{}'::text[], 'anon : aucune fonction');
select is(tests.elus_functions('authenticated'),
  array['delete_candidate_list', 'delete_commission', 'delete_election', 'delete_representative', 'save_candidate_list', 'save_commission', 'save_contact', 'save_election', 'save_representative'],
  'authenticated : les neuf fonctions d''écriture seulement (élus, commissions, contact, élections ; exceptions advisor 0029 listées dans plan-elus.md)');
select is(tests.elus_functions('service_role'), '{}'::text[], 'service_role : aucune fonction');

select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'elus' and p.prosecdef and p.proconfig = array['search_path=""']),
  array['delete_candidate_list', 'delete_commission', 'delete_election', 'delete_representative', 'save_candidate_list', 'save_commission', 'save_contact', 'save_election', 'save_representative'],
  'fonctions : security definer, search_path vide');

select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}') from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'elus' and c.relkind in ('r', 'p') and not c.relrowsecurity),
  '{}'::text[], 'RLS active sur toutes les tables du schéma');

select is((select public from storage.buckets where id = 'elus-photos'), false, 'bucket elus-photos : privé');

-- -----------------------------------------------------------------------------
-- 2. Lecture : chacun son CSE, rubrique active
-- -----------------------------------------------------------------------------
select tests.login_as('a.m1');
select set_eq('select full_name from elus.representatives', array['Alice Martin'], 'membre du CSE A : élus de son CSE seulement');
select set_eq('select name from elus.commissions', array['Restauration'], 'membre du CSE A : commissions de son CSE seulement');
select is((select count(*)::int from elus.commission_members), 1, 'membre du CSE A : membres des commissions de son CSE seulement');
select set_eq('select email from elus.contacts', array['cse@a.test'], 'membre du CSE A : contact de son CSE seulement');
select tests.logout();

select tests.login_as('b.admin');
select set_eq('select full_name from elus.representatives', array['Bruno Petit'], 'admin du CSE B : élus de son CSE seulement');
select tests.logout();

select tests.login_as('super');
select is((select count(*)::int from elus.representatives), 2, 'super-admin : voit les élus des CSE');
select tests.logout();

select tests.login_as('nobody');
select is((select count(*)::int from elus.representatives) + (select count(*)::int from elus.commissions)
          + (select count(*)::int from elus.contacts), 0, 'compte sans CSE : rien');
select tests.logout();

select tests.login_anon();
select throws_ok('select count(*) from elus.representatives', '42501', null, 'visiteur non connecté : élus inaccessibles');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 3. Élus : admin de son CSE seulement, jamais en direct
-- -----------------------------------------------------------------------------
select is(tests.en_tant_que('a.m1', $$select elus.save_representative(null, 'Pirate', 'titulaire', null, null, null, null, null, null, null)$$)->>'code',
  '42501', 'membre : création refusée');
select is(tests.en_tant_que('super', $$select elus.save_representative(null, 'Pirate', 'titulaire', null, null, null, null, null, null, null)$$)->>'code',
  '42501', 'super-admin sans CSE : création refusée');
select is(tests.en_tant_que('a.m1', format($$select elus.delete_representative(%L)$$, tests.id('a.elu')))->>'code',
  '42501', 'membre : suppression refusée');
select is(tests.en_tant_que('a.admin', $$insert into elus.representatives (org_id, full_name, mandate) values (platform_private.current_org_id(), 'X', 'titulaire') returning jsonb_build_object('id', id)$$)->>'code',
  '42501', 'admin : aucune écriture directe dans la table');

-- Création par l'admin A : textes nettoyés, valeurs vides → null, photo dans son dossier.
create table tests.photo_a as select tests.photo('a.org') as chemin;
create table tests.cree as
  select tests.en_tant_que('a.admin', format(
    $$select elus.save_representative(null, '  Chloé Durand ', 'suppleant', ' Référente harcèlement ', ' Cadres ', ' Liste unie ', ' Logistique, site de Lyon ', ' Chloe.Durand@A.test ', ' 06 12  34 56 78 ', %L)$$,
    (select chemin from tests.photo_a))) as r;
select ok((select r ? 'id' from tests.cree), 'admin A : élu créé');
select is(
  (select concat_ws('|', full_name, mandate, office, college, union_name, job_title, email, phone, photo_path = (select chemin from tests.photo_a),
                    org_id = tests.id('a.org'), created_by = tests.id('a.admin'))
     from elus.representatives where id = ((select r from tests.cree)->>'id')::uuid),
  'Chloé Durand|suppleant|Référente harcèlement|Cadres|Liste unie|Logistique, site de Lyon|chloe.durand@a.test|06 12 34 56 78|t|t|t',
  'textes nettoyés, e-mail en minuscules, rattaché au CSE A et à son auteur');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'create_representative'), 1, 'journal : création');

create table tests.vide as
  select tests.en_tant_que('a.admin', $$select elus.save_representative(null, 'Sans détail', 'representant_syndical', ' ', '', ' ', '', '', ' ', null)$$) as r;
select is(
  (select concat_ws('|', office is null, college is null, union_name is null, job_title is null, email is null, phone is null, photo_path is null)
     from elus.representatives where id = ((select r from tests.vide)->>'id')::uuid),
  't|t|t|t|t|t|t', 'champs facultatifs vides : null');

-- Refus : champs invalides.
select is(tests.en_tant_que('a.admin', $$select elus.save_representative(null, '  ', 'titulaire', null, null, null, null, null, null, null)$$)->>'erreur',
  'Indiquez le nom de l''élu.', 'nom vide : refusé');
select is(tests.en_tant_que('a.admin', format($$select elus.save_representative(null, %L, 'titulaire', null, null, null, null, null, null, null)$$, repeat('x', 81)))->>'erreur',
  'Le nom ne doit pas dépasser 80 caractères.', 'nom trop long : refusé');
select is(tests.en_tant_que('a.admin', $$select elus.save_representative(null, 'X', 'president', null, null, null, null, null, null, null)$$)->>'erreur',
  'Choisissez le mandat.', 'mandat inconnu : refusé');
select is(tests.en_tant_que('a.admin', $$select elus.save_representative(null, 'X', 'titulaire', null, null, null, null, 'pas-une-adresse', null, null)$$)->>'erreur',
  'Adresse e-mail invalide.', 'e-mail invalide : refusé');
select is(tests.en_tant_que('a.admin', $$select elus.save_representative(null, 'X', 'titulaire', null, null, null, null, null, 'appelez-moi', null)$$)->>'erreur',
  'Numéro de téléphone invalide.', 'téléphone invalide : refusé');
select ok(tests.en_tant_que('a.admin', $$select elus.save_representative(null, 'Numéro international', 'titulaire', null, null, null, null, null, '+33 6 12 34 56 78', null)$$) ? 'id',
  'téléphone au format international : accepté');
select is(tests.en_tant_que('a.admin', format($$select elus.save_representative(null, 'X', 'titulaire', null, null, null, null, null, null, %L)$$, tests.photo('b.org')))->>'erreur',
  'Photo invalide.', 'photo rangée dans le dossier du CSE B : refusée');
select is(tests.en_tant_que('a.admin', format($$select elus.save_representative(null, 'X', 'titulaire', null, null, null, null, null, null, %L)$$, tests.id('a.org')::text || '/../x.jpg'))->>'erreur',
  'Photo invalide.', 'chemin de photo mal formé : refusé');

-- Modification : son CSE seulement ; l'ancienne photo est renvoyée (à retirer du stockage).
create table tests.modif as
  select tests.en_tant_que('a.admin', format(
    $$select elus.save_representative(%L, 'Chloé Durand', 'titulaire', 'Secrétaire adjointe', null, null, null, null, null, null)$$,
    ((select r from tests.cree)->>'id'))) as r;
select is((select r->>'old_photo_path' from tests.modif), (select chemin from tests.photo_a), 'modification : ancienne photo renvoyée');
select is((select mandate || '|' || office || '|' || (photo_path is null) from elus.representatives where id = ((select r from tests.cree)->>'id')::uuid),
  'titulaire|Secrétaire adjointe|true', 'modification enregistrée, photo retirée');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'update_representative'), 1, 'journal : modification');
select is(tests.en_tant_que('a.admin', format($$select elus.save_representative(%L, 'Volé', 'titulaire', null, null, null, null, null, null, null)$$, tests.id('b.elu')))->>'erreur',
  'Élu introuvable.', 'admin A : élu du CSE B introuvable');
select is((select full_name from elus.representatives where id = tests.id('b.elu')), 'Bruno Petit', 'élu du CSE B intact');

-- -----------------------------------------------------------------------------
-- 4. Commissions : membres du même CSE, un seul président choisi parmi eux
-- -----------------------------------------------------------------------------
select is(tests.en_tant_que('a.m1', $$select elus.save_commission(null, 'Pirate', null, null, null)$$)->>'code',
  '42501', 'membre : création de commission refusée');

create table tests.com as
  select tests.en_tant_que('a.admin', format(
    $$select elus.save_commission(null, ' CSSCT ', E'  Santé, sécurité\r\net conditions de travail. ', array[%L, %L, %L]::uuid[], %L)$$,
    tests.id('a.elu'), (select r->>'id' from tests.cree), tests.id('a.elu'), (select r->>'id' from tests.cree))) as r;
select ok((select r ? 'id' from tests.com), 'admin A : commission créée');
select is((select name || '|' || description from elus.commissions where id = ((select r from tests.com)->>'id')::uuid),
  E'CSSCT|Santé, sécurité\net conditions de travail.', 'nom et description nettoyés');
select is((select count(*)::int from elus.commission_members where commission_id = ((select r from tests.com)->>'id')::uuid), 2,
  'membres en double comptés une fois');
select is((select representative_id::text from elus.commission_members where commission_id = ((select r from tests.com)->>'id')::uuid and is_chair),
  (select r->>'id' from tests.cree), 'président enregistré');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'create_commission'), 1, 'journal : création de commission');

select is(tests.en_tant_que('a.admin', format($$select elus.save_commission(null, 'Mixte', null, array[%L]::uuid[], null)$$, tests.id('b.elu')))->>'erreur',
  'Élu introuvable.', 'élu du CSE B dans une commission du CSE A : refusé');
select is(tests.en_tant_que('a.admin', format($$select elus.save_commission(null, 'Sans président', null, array[%L]::uuid[], %L)$$, tests.id('a.elu'), (select r->>'id' from tests.cree)))->>'erreur',
  'Le président doit être membre de la commission.', 'président hors de la commission : refusé');
select is(tests.en_tant_que('a.admin', $$select elus.save_commission(null, 'restauration', null, null, null)$$)->>'erreur',
  'Une commission porte déjà ce nom.', 'nom déjà pris (sans tenir compte des majuscules) : refusé');
select ok(tests.en_tant_que('b.admin', $$select elus.save_commission(null, 'Restauration', null, null, null)$$) ? 'id',
  'le même nom est libre dans un autre CSE');
select is(tests.en_tant_que('a.admin', $$select elus.save_commission(null, ' ', null, null, null)$$)->>'erreur',
  'Donnez un nom à la commission.', 'nom vide : refusé');
select is(tests.en_tant_que('a.admin', format($$select elus.save_commission(null, 'X', %L, null, null)$$, repeat('x', 1001)))->>'erreur',
  'La description ne doit pas dépasser 1000 caractères.', 'description trop longue : refusée');

-- Modification : la liste des membres remplace l'ancienne.
select is(tests.en_tant_que('a.admin', format($$select elus.save_commission(%L, 'CSSCT', null, array[%L]::uuid[], null)$$,
  (select r->>'id' from tests.com), tests.id('a.elu')))::text, (select r::text from tests.com), 'admin A : modifie sa commission');
select is((select array_agg(representative_id::text || ':' || is_chair) from elus.commission_members where commission_id = ((select r from tests.com)->>'id')::uuid),
  array[tests.id('a.elu')::text || ':false'], 'membres remplacés, plus de président');
select is(tests.en_tant_que('a.admin', format($$select elus.save_commission(%L, 'Volée', null, null, null)$$, tests.id('b.com')))->>'erreur',
  'Commission introuvable.', 'admin A : commission du CSE B introuvable');
select is((select name from elus.commissions where id = tests.id('b.com')), 'Loisirs', 'commission du CSE B intacte');
select is((select count(*)::int from elus.commission_members where commission_id = tests.id('b.com')), 1, 'membres de la commission du CSE B intacts');

select throws_ok(
  format($$insert into elus.commission_members (commission_id, representative_id, org_id) values (%L, %L, %L)$$,
    tests.id('a.com'), tests.id('b.elu'), tests.id('a.org')),
  '23503', null, 'clé composite : un élu du CSE B ne peut pas siéger dans une commission du CSE A');

-- Suppression d'un élu : il quitte ses commissions ; sa photo est renvoyée.
create table tests.photo_b as select tests.photo('a.org') as chemin;
create table tests.avec_photo as
  select tests.en_tant_que('a.admin', format($$select elus.save_representative(null, 'Photo', 'titulaire', null, null, null, null, null, null, %L)$$,
    (select chemin from tests.photo_b))) as r;
select is(tests.en_tant_que('a.admin', format($$select elus.delete_representative(%L)$$, tests.id('b.elu')))->>'erreur',
  'Élu introuvable.', 'admin A : ne supprime pas un élu du CSE B');
select is(tests.en_tant_que('a.admin', format($$select elus.delete_representative(%L)$$, (select r->>'id' from tests.avec_photo)))->>'photo_path',
  (select chemin from tests.photo_b), 'suppression : photo renvoyée');
select is(tests.en_tant_que('a.admin', format($$select elus.delete_representative(%L)$$, tests.id('a.elu')))->>'id',
  tests.id('a.elu')::text, 'admin A : supprime un élu de son CSE');
select is((select count(*)::int from elus.commission_members where representative_id = tests.id('a.elu')), 0, 'élu supprimé : retiré de ses commissions');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'delete_representative'), 2, 'journal : suppression');
select is((select count(*)::int from platform.audit_log where action = 'delete_representative' and details::text like '%Alice%'), 0,
  'journal : sans le nom de l''élu');

-- Suppression d'une commission.
select is(tests.en_tant_que('a.admin', format($$select elus.delete_commission(%L)$$, tests.id('b.com')))->>'erreur',
  'Commission introuvable.', 'admin A : ne supprime pas une commission du CSE B');
select is(tests.en_tant_que('a.admin', format($$select elus.delete_commission(%L)$$, tests.id('a.com')))->>'id',
  tests.id('a.com')::text, 'admin A : supprime une commission de son CSE');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'delete_commission'), 1, 'journal : suppression de commission');

-- -----------------------------------------------------------------------------
-- 5. Contact du CSE
-- -----------------------------------------------------------------------------
select is(tests.en_tant_que('a.m1', $$select elus.save_contact('x@a.test', null, null, null)$$)->>'code', '42501', 'membre : contact refusé');
select is(tests.en_tant_que('a.admin', $$select elus.save_contact(' CSE@A.test ', ' 01 23 45 67 89 ', ' Bâtiment B, 1er étage ', E' Mardi 12 h - 14 h\r\n')$$)->>'ok',
  'true', 'admin A : contact enregistré');
select is((select concat_ws('|', email, phone, location, office_hours, updated_by = tests.id('a.admin')) from elus.contacts where org_id = tests.id('a.org')),
  'cse@a.test|01 23 45 67 89|Bâtiment B, 1er étage|Mardi 12 h - 14 h|t', 'contact nettoyé et remplacé');
select is(tests.en_tant_que('a.admin', $$select elus.save_contact('pas-une-adresse', null, null, null)$$)->>'erreur', 'Adresse e-mail invalide.', 'contact : e-mail invalide refusé');
select is(tests.en_tant_que('a.admin', format($$select elus.save_contact(null, null, null, %L)$$, repeat('x', 301)))->>'erreur',
  'Les permanences ne doivent pas dépasser 300 caractères.', 'contact : permanences trop longues refusées');
select is(tests.en_tant_que('a.admin', $$select elus.save_contact(' ', '', null, ' ')$$)->>'ok', 'true', 'admin A : contact vidé');
select is((select count(*)::int from elus.contacts where org_id = tests.id('a.org')), 0, 'contact vide : retiré');
select is((select email from elus.contacts where org_id = tests.id('b.org')), 'cse@b.test', 'contact du CSE B intact');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'update_cse_contact'), 2, 'journal : contact');

-- -----------------------------------------------------------------------------
-- 6. Photos : bucket privé, dossier du CSE
-- -----------------------------------------------------------------------------
insert into storage.objects (bucket_id, name) values
  ('elus-photos', tests.id('a.org')::text || '/a.jpg'),
  ('elus-photos', tests.id('b.org')::text || '/b.jpg');

select tests.login_as('a.m1');
select is((select count(*)::int from storage.objects where bucket_id = 'elus-photos'), 1, 'membre A : voit les photos de son CSE seulement');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('elus-photos', %L)$$, tests.id('a.org')::text || '/x.jpg'),
  '42501', null, 'membre A : dépôt refusé');
select tests.logout();

select tests.login_as('a.admin');
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('elus-photos', %L)$$, tests.id('a.org')::text || '/admin.jpg'),
  'admin A : dépôt dans le dossier de son CSE');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('elus-photos', %L)$$, tests.id('b.org')::text || '/pirate.jpg'),
  '42501', null, 'admin A : dépôt dans le dossier du CSE B refusé');
select tests.logout();

select tests.login_as('nobody');
select is((select count(*)::int from storage.objects where bucket_id = 'elus-photos'), 0, 'compte sans CSE : aucune photo');
select tests.logout();

select tests.login_as('super');
select is((select count(*)::int from storage.objects where bucket_id = 'elus-photos'), 3, 'super-admin : voit les photos (nettoyage d''un client supprimé)');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('elus-photos', %L)$$, tests.id('a.org')::text || '/super.jpg'),
  '42501', null, 'super-admin : aucun dépôt');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 7. Départ d'un membre, rubrique suspendue ou absente, CSE supprimé
-- -----------------------------------------------------------------------------
-- Auteur retiré du CSE : la fiche reste, sans auteur.
delete from platform.memberships where user_id = tests.id('b.admin');
select is((select created_by from elus.representatives where id = tests.id('b.elu')), null::uuid, 'auteur retiré : élu gardé, sans auteur');

update platform.org_modules set disabled_at = now() where org_id = tests.id('a.org') and module = 'elus';
select tests.login_as('a.admin');
select is((select count(*)::int from elus.representatives) + (select count(*)::int from elus.commissions), 0,
  'rubrique suspendue : l''admin ne lit plus rien');
select is((select count(*)::int from storage.objects where bucket_id = 'elus-photos'), 0, 'rubrique suspendue : photos illisibles');
select tests.logout();
select is(tests.en_tant_que('a.admin', $$select elus.save_representative(null, 'X', 'titulaire', null, null, null, null, null, null, null)$$)->>'code',
  '42501', 'rubrique suspendue : création refusée');
select is(tests.en_tant_que('a.admin', $$select elus.save_contact('x@a.test', null, null, null)$$)->>'code',
  '42501', 'rubrique suspendue : contact refusé');

delete from platform.org_modules where org_id = tests.id('b.org') and module = 'elus';
select tests.login_as('b.m1');
select is((select count(*)::int from elus.representatives), 0, 'rubrique non activée : le membre ne lit rien');
select tests.logout();

-- Suppression du CSE : tout part avec lui.
delete from platform.organizations where id = tests.id('b.org');
select is((select count(*)::int from elus.representatives where org_id = tests.id('b.org'))
          + (select count(*)::int from elus.commissions where org_id = tests.id('b.org'))
          + (select count(*)::int from elus.commission_members where org_id = tests.id('b.org'))
          + (select count(*)::int from elus.contacts where org_id = tests.id('b.org')), 0, 'CSE supprimé : élus, commissions et contact supprimés');

select * from finish();
rollback;
