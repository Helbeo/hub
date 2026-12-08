-- =============================================================================
-- Plateforme (migration 23) : can_access_platform, réservée au serveur.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

select function_privs_are('platform', 'can_access_platform', array['text'], 'anon', array[]::text[], 'anon : can_access_platform interdite');
select function_privs_are('platform', 'can_access_platform', array['text'], 'authenticated', array[]::text[], 'authenticated : can_access_platform interdite');
select function_privs_are('platform', 'can_access_platform', array['text'], 'service_role', array['EXECUTE'], 'service_role : can_access_platform');
select is(
  (select p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'platform' and p.proname = 'can_access_platform'),
  true, 'can_access_platform : security definer, search_path vide');

select is(platform.can_access_platform('super@test.local'), true, 'super-admin : oui');
select is(platform.can_access_platform('  SUPER@Test.Local '), true, 'super-admin : casse et blancs ignorés');
select is(platform.can_access_platform('admin@a.test'), false, 'admin de CSE : non');
select is(platform.can_access_platform('m1@a.test'), false, 'membre : non');
select is(platform.can_access_platform('nobody@test.local'), false, 'compte sans CSE : non');
select is(platform.can_access_platform('inconnu@test.local'), false, 'adresse inconnue : non');
select is(platform.can_access_platform(''), false, 'adresse vide : non');
select is(platform.can_access_platform(null), false, 'adresse nulle : non');

select * from finish();
rollback;
