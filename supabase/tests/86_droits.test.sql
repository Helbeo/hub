-- =============================================================================
-- Rubrique « Vos droits » (migration 34) : droits (listes fermées), lecture par les
-- membres de leur CSE (rubrique active), écritures par les fonctions (admin de son CSE),
-- PDF dans le bucket privé du CSE, journal, rubrique suspendue, CSE supprimé.
-- Tout se passe dans une transaction annulée à la fin.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

insert into platform.org_modules (org_id, module) values (tests.id('a.org'), 'droits'), (tests.id('b.org'), 'droits');
insert into droits.entries (id, org_id, topic, title, body) values
  (tests.new_id('a.cr'), tests.id('a.org'), 'conges', 'Fiche A', 'Réponse A'),
  (tests.new_id('b.cr'), tests.id('b.org'), 'conges', 'Fiche B', 'Réponse B');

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

create function tests.droits_functions(p_role text) returns text[]
language sql stable as $$
  select coalesce(array_agg(p.proname::text order by p.proname), '{}')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'droits' and has_function_privilege(p_role, p.oid, 'EXECUTE')
$$;

create function tests.droits_tables(p_role text, p_write boolean) returns text[]
language sql stable as $$
  select coalesce(array_agg(c.relname::text order by c.relname), '{}')
    from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'droits' and c.relkind in ('r', 'p', 'v', 'm')
     and case when p_write
              then has_table_privilege(p_role, c.oid, 'INSERT') or has_table_privilege(p_role, c.oid, 'DELETE')
                   or has_any_column_privilege(p_role, c.oid, 'UPDATE') or has_any_column_privilege(p_role, c.oid, 'INSERT')
              else has_any_column_privilege(p_role, c.oid, 'SELECT') end
$$;

create function tests.pdf(p_org text) returns text
language sql as $$ select tests.id(p_org)::text || '/' || gen_random_uuid()::text || '.pdf' $$;

grant execute on all functions in schema tests to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Catalogue, droits (listes fermées), RLS
-- -----------------------------------------------------------------------------
select is((select name from platform.modules where code = 'droits'), 'Vos droits', 'catalogue du socle : droits');

select is(tests.droits_tables('anon', false), '{}'::text[], 'anon : aucune table lisible');
select is(tests.droits_tables('anon', true), '{}'::text[], 'anon : aucune écriture');
select is(tests.droits_tables('authenticated', false), array['entries'], 'authenticated : entries en lecture');
select is(tests.droits_tables('authenticated', true), '{}'::text[], 'authenticated : aucune écriture directe');
select is(tests.droits_tables('service_role', false), '{}'::text[], 'service_role : aucune lecture directe');
select is(tests.droits_tables('service_role', true), '{}'::text[], 'service_role : aucune écriture directe');

select is(tests.droits_functions('anon'), '{}'::text[], 'anon : aucune fonction');
select is(tests.droits_functions('authenticated'), array['delete_entry', 'save_entry'],
  'authenticated : les deux fonctions d''écriture seulement (exceptions advisor 0029 listées dans plan-droits.md)');
select is(tests.droits_functions('service_role'), '{}'::text[], 'service_role : aucune fonction');

select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'droits' and p.prosecdef and 'search_path=""' = any(p.proconfig)),
  array['delete_entry', 'save_entry'], 'fonctions security definer, search_path vide');
select ok((select relrowsecurity from pg_class where oid = 'droits.entries'::regclass), 'RLS active sur entries');

select is((select public from storage.buckets where id = 'droits-documents'), false, 'bucket droits-documents : privé');
select is((select allowed_mime_types from storage.buckets where id = 'droits-documents'), array['application/pdf'], 'bucket droits-documents : PDF seulement');

-- -----------------------------------------------------------------------------
-- 2. Lecture : chacun son CSE
-- -----------------------------------------------------------------------------
select tests.login_as('a.m1');
select set_eq('select title from droits.entries', array['Fiche A'], 'membre A : fiches de son CSE seulement');
select tests.logout();

select tests.login_as('nobody');
select is((select count(*)::int from droits.entries), 0, 'compte sans CSE : rien');
select tests.logout();

select tests.login_as('super');
select is((select count(*)::int from droits.entries), 2, 'super-admin : voit les fiches des CSE');
select tests.logout();

select tests.login_anon();
select throws_ok('select count(*) from droits.entries', '42501', null, 'visiteur non connecté : inaccessible');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 3. Écritures : admin de son CSE, par les fonctions
-- -----------------------------------------------------------------------------
select is(tests.en_tant_que('a.m1', $$select droits.save_entry(null, 'conges', 'X', 'R', null)$$)->>'code', '42501', 'membre : création refusée');
select is(tests.en_tant_que('a.admin', $$insert into droits.entries (org_id, topic, title, body) values (platform_private.current_org_id(), 'conges', 'X', 'Y') returning jsonb_build_object('id', id)$$)->>'code',
  '42501', 'admin : aucune écriture directe');

create table tests.cr as
  select tests.en_tant_que('a.admin', format($$select droits.save_entry(null, 'mutuelle', ' Comment ajouter mon conjoint ? ', E' Envoyez le formulaire.\r\n', %L)$$, tests.pdf('a.org'))) as r;
select ok((select r ? 'id' from tests.cr), 'admin A : fiche créée');
select is((select concat_ws('|', topic, title, body, org_id = tests.id('a.org'), created_by = tests.id('a.admin'))
             from droits.entries where id = ((select r from tests.cr)->>'id')::uuid),
  'mutuelle|Comment ajouter mon conjoint ?|Envoyez le formulaire.|t|t', 'textes nettoyés, rattachée au CSE A et à son auteur');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'create_rights_entry'), 1, 'journal : création');

select is(tests.en_tant_que('a.admin', $$select droits.save_entry(null, 'conges', 'X', '  ', null)$$)->>'erreur',
  'Écrivez la réponse ou ajoutez un document PDF.', 'ni réponse ni PDF : refusé');
select is(tests.en_tant_que('a.admin', $$select droits.save_entry(null, 'conges', '', 'R', null)$$)->>'erreur', 'Écrivez la question ou le titre du document.', 'question vide : refusée');
select is(tests.en_tant_que('a.admin', $$select droits.save_entry(null, 'secret', 'X', 'R', null)$$)->>'erreur', 'Choisissez un thème.', 'thème inconnu : refusé');
select is(tests.en_tant_que('a.admin', format($$select droits.save_entry(null, 'conges', 'X', %L, null)$$, repeat('x', 8001)))->>'erreur', 'La réponse ne doit pas dépasser 8000 caractères.', 'réponse trop longue : refusée');
select is(tests.en_tant_que('a.admin', format($$select droits.save_entry(null, 'accords', 'X', null, %L)$$, tests.pdf('b.org')))->>'erreur', 'Fichier invalide.', 'PDF du dossier d''un autre CSE : refusé');
select is(tests.en_tant_que('a.admin', format($$select droits.save_entry(null, 'accords', 'X', null, %L)$$, tests.id('a.org')::text || '/x.exe'))->>'erreur', 'Fichier invalide.', 'fichier non PDF : refusé');

-- Modification : renvoie l'ancien PDF (à retirer du stockage).
create table tests.modif as
  select tests.en_tant_que('a.admin', format($$select droits.save_entry(%L, 'mutuelle', 'Comment ajouter mon conjoint ?', 'Envoyez le formulaire.', null)$$, (select r->>'id' from tests.cr))) as r;
select is((select r->>'old_file_path' from tests.modif), (select r->>'file_path' from tests.cr), 'modification : ancien PDF renvoyé');
select is((select file_path from droits.entries where id = ((select r from tests.cr)->>'id')::uuid), null, 'modification : PDF retiré');
select is(tests.en_tant_que('a.admin', format($$select droits.save_entry(%L, 'conges', 'X', 'R', null)$$, tests.id('b.cr')))->>'erreur',
  'Fiche introuvable.', 'admin A : fiche du CSE B introuvable');
select is((select title from droits.entries where id = tests.id('b.cr')), 'Fiche B', 'fiche du CSE B intacte');

select is(tests.en_tant_que('a.admin', format($$select droits.delete_entry(%L)$$, tests.id('b.cr')))->>'erreur', 'Fiche introuvable.', 'admin A : suppression chez le CSE B refusée');
select is(tests.en_tant_que('a.m1', format($$select droits.delete_entry(%L)$$, tests.id('a.cr')))->>'code', '42501', 'membre : suppression refusée');
select is(tests.en_tant_que('a.admin', format($$select droits.delete_entry(%L)$$, tests.id('a.cr')))->>'id', tests.id('a.cr')::text, 'admin A : suppression');
select is((select count(*)::int from droits.entries where id = tests.id('a.cr')), 0, 'supprimée');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action in ('update_rights_entry', 'delete_rights_entry')), 2, 'journal : modification et suppression');

-- -----------------------------------------------------------------------------
-- 4. PDF : bucket privé, dossier du CSE
-- -----------------------------------------------------------------------------
insert into storage.objects (bucket_id, name) values
  ('droits-documents', tests.id('a.org')::text || '/a.pdf'),
  ('droits-documents', tests.id('b.org')::text || '/b.pdf');
select tests.login_as('a.m1');
select is((select count(*)::int from storage.objects where bucket_id = 'droits-documents'), 1, 'membre A : PDF de son CSE seulement');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('droits-documents', %L)$$, tests.id('a.org')::text || '/x.pdf'), '42501', null, 'membre A : dépôt refusé');
select tests.logout();
select tests.login_as('a.admin');
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('droits-documents', %L)$$, tests.id('a.org')::text || '/admin.pdf'), 'admin A : dépôt dans son dossier');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('droits-documents', %L)$$, tests.id('b.org')::text || '/pirate.pdf'), '42501', null, 'admin A : dépôt chez le CSE B refusé');
select tests.logout();
select tests.login_as('super');
select is((select count(*)::int from storage.objects where bucket_id = 'droits-documents'), 3, 'super-admin : voit les PDF (nettoyage d''un client supprimé)');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 5. Rubrique suspendue, CSE supprimé
-- -----------------------------------------------------------------------------
update platform.org_modules set disabled_at = now() where org_id = tests.id('b.org') and module = 'droits';
select tests.login_as('b.admin');
select is((select count(*)::int from droits.entries), 0, 'rubrique suspendue : rien de lisible');
select is((select count(*)::int from storage.objects where bucket_id = 'droits-documents'), 0, 'rubrique suspendue : PDF illisibles');
select tests.logout();
select is(tests.en_tant_que('b.admin', $$select droits.save_entry(null, 'conges', 'X', 'R', null)$$)->>'code', '42501', 'rubrique suspendue : création refusée');

delete from platform.organizations where id = tests.id('b.org');
select is((select count(*)::int from droits.entries where org_id = tests.id('b.org')), 0, 'CSE supprimé : fiches supprimées');

select * from finish();
rollback;
