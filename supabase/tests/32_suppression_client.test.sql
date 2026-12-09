-- =============================================================================
-- Suppression d'un client (migration 25) : delete_client, réservée aux super-admins.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

create function tests.supprimer(p_user text, p_sub text, p_conf text) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform tests.login_as(p_user);
  begin
    r := platform.delete_client(p_sub, p_conf);
  exception when others then
    r := jsonb_build_object('erreur', sqlerrm, 'code', sqlstate);
  end;
  perform tests.logout();
  return r;
end $$;

-- Droits
select function_privs_are('platform', 'delete_client', array['text', 'text'], 'anon', array[]::text[], 'anon : delete_client interdite');
select function_privs_are('platform', 'delete_client', array['text', 'text'], 'service_role', array[]::text[], 'service_role : delete_client interdite');
select function_privs_are('platform', 'delete_client', array['text', 'text'], 'authenticated', array['EXECUTE'], 'authenticated : delete_client (contrôle dedans)');
select is(
  (select p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'platform' and p.proname = 'delete_client'),
  true, 'delete_client : security definer, search_path vide');

-- Refus
select is(tests.supprimer('a.admin', 'cse-b', 'cse-b') ->> 'code', '42501', 'admin de CSE : refusé');
select is(tests.supprimer('a.admin', 'cse-a', 'cse-a') ->> 'code', '42501', 'admin de CSE : refusé, même pour son CSE');
select is(tests.supprimer('a.m1', 'cse-a', 'cse-a') ->> 'code', '42501', 'membre : refusé');
select is(tests.supprimer('nobody', 'cse-a', 'cse-a') ->> 'code', '42501', 'compte sans CSE : refusé');
select is(tests.supprimer('super', 'inconnu', 'inconnu') ->> 'erreur', 'Client introuvable.', 'client inconnu');
select ok(tests.supprimer('super', 'cse-a', 'cse-b') ->> 'erreur' like 'Confirmation incorrecte%', 'confirmation : autre client');
select ok(tests.supprimer('super', 'cse-a', '') ->> 'erreur' like 'Confirmation incorrecte%', 'confirmation : vide');
select ok(tests.supprimer('super', 'cse-a', null) ->> 'erreur' like 'Confirmation incorrecte%', 'confirmation : nulle');
select is((select count(*)::int from platform.organizations where subdomain = 'cse-a'), 1, 'après les refus : client intact');

-- Un super-admin membre de cse-a (comme sur hub-dev) : son compte est gardé.
insert into auth.users (id, email) values (tests.new_id('a.super'), 'super2@a.test');
insert into platform.platform_admins (user_id) values (tests.id('a.super'));
insert into platform.memberships (user_id, org_id, role, display_name) values (tests.id('a.super'), tests.id('a.org'), 'admin', 'Super A');

-- Suppression (casse et blancs ignorés)
select is(tests.supprimer('super', ' CSE-A ', 'Cse-A') - 'org_id',
  jsonb_build_object('subdomain', 'cse-a', 'members', 4, 'accounts_deleted', 3), 'super-admin : client supprimé, 4 membres, 3 comptes');
select is((select count(*)::int from platform.organizations where id = tests.id('a.org')), 0, 'client effacé');
select is(tests.tables_without_rows_of(tests.id('a.org')) @> array(select relname from tests.org_tables()), true,
  'plus aucune ligne du client dans les tables de platform');
select is((select count(*)::int from pronos.contests where org_id = tests.id('a.org')), 0, 'PRONOS : rien du client');
select is((select count(*)::int from platform_private.org_removals where org_id = tests.id('a.org')), 0, 'retraits : rien du client');
select is((select count(*)::int from auth.users where id in (tests.id('a.m1'), tests.id('a.m2'), tests.id('a.admin'))), 0, 'comptes des membres effacés');
select is((select count(*)::int from auth.users where id = tests.id('a.super')), 1, 'compte super-admin membre : gardé');
select is((select count(*)::int from auth.users where id in (tests.id('super'), tests.id('nobody'))), 2, 'autres comptes sans CSE : gardés');

-- L'autre client : intact.
select is((select count(*)::int from platform.organizations where id = tests.id('b.org')), 1, 'autre client : intact');
select is((select count(*)::int from platform.memberships where org_id = tests.id('b.org')), 3, 'autre client : ses 3 membres');
select is((select count(*)::int from auth.users where id in (tests.id('b.m1'), tests.id('b.m2'), tests.id('b.admin'))), 3, 'autre client : comptes gardés');
select is((select count(*)::int from platform.events where org_id = tests.id('b.org')), 1, 'autre client : son événement');

-- Journal de la plateforme (org_id null), sans adresse.
select is(
  (select details - 'org_id' from platform.audit_log where action = 'delete_org' and org_id is null),
  jsonb_build_object('subdomain', 'cse-a', 'kind', 'cse', 'members', 4, 'accounts_deleted', 3), 'journal : delete_org');
select is((select actor_id from platform.audit_log where action = 'delete_org'), tests.id('super'), 'journal : acteur = super-admin');
select ok((select details::text not like '%@%' from platform.audit_log where action = 'delete_org'), 'journal : aucune adresse');

-- Une seconde fois : introuvable.
select is(tests.supprimer('super', 'cse-a', 'cse-a') ->> 'erreur', 'Client introuvable.', 'déjà supprimé : introuvable');

-- Storage : deux politiques réservées aux super-admins, bucket event-images seulement.
select is(
  (select array_agg(policyname::text order by policyname) from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname like 'event_images_platform_%'),
  array['event_images_platform_delete', 'event_images_platform_select'], 'Storage : lecture et suppression des images par un super-admin');

select * from finish();
rollback;
