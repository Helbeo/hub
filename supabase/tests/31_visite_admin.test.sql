-- =============================================================================
-- Visite guidée de l'administration (migration 24) : finish_admin_tour marque la
-- visite de l'admin connecté, et seulement la sienne ; personne n'écrit la colonne
-- directement. Transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- Appel de finish_admin_tour en tant que p_user : réponse, ou {"erreur": message}.
create function tests.visite(p_user text) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform tests.login_as(p_user);
  begin
    r := platform.finish_admin_tour();
  exception when others then
    r := jsonb_build_object('erreur', sqlerrm, 'code', sqlstate);
  end;
  perform tests.logout();
  return r;
end $$;

create function tests.visite_de(p text) returns timestamptz
language sql stable as $$ select admin_tour_done_at from platform.memberships where user_id = tests.id(p) $$;

-- -----------------------------------------------------------------------------
-- 1. Droits
-- -----------------------------------------------------------------------------
select function_privs_are('platform', 'finish_admin_tour', array[]::text[], 'anon', array[]::text[], 'anon : finish_admin_tour interdite');
select function_privs_are('platform', 'finish_admin_tour', array[]::text[], 'authenticated', array['EXECUTE'], 'authenticated : finish_admin_tour');
select function_privs_are('platform', 'finish_admin_tour', array[]::text[], 'service_role', array[]::text[], 'service_role : finish_admin_tour interdite');
select is(
  (select p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'platform' and p.proname = 'finish_admin_tour'),
  true, 'finish_admin_tour : security definer, search_path vide');
select column_privs_are('platform', 'memberships', 'admin_tour_done_at', 'authenticated', array['SELECT'],
  'authenticated : admin_tour_done_at en lecture seule');
select column_privs_are('platform', 'memberships', 'admin_tour_done_at', 'anon', array[]::text[], 'anon : rien');

-- Au départ : visite à faire pour tous les comptes des CSE d'essai (le seed local, lui,
-- marque ses admins : on ne compte que les CSE A et B des fixtures).
create function tests.visites_faites() returns int
language sql stable as $$
  select count(*)::int from platform.memberships
   where admin_tour_done_at is not null and org_id in (tests.id('a.org'), tests.id('b.org'))
$$;
select is(tests.visites_faites(), 0, 'au départ : aucune visite faite');

-- -----------------------------------------------------------------------------
-- 2. Refus : membre, compte sans CSE, visiteur ; écriture directe
-- -----------------------------------------------------------------------------
select is(tests.visite('a.m1')->>'code', '42501', 'membre : refusé');
select is(tests.visite('nobody')->>'code', '42501', 'compte sans CSE : refusé');
select tests.login_anon();
select throws_ok('select platform.finish_admin_tour()', '42501', null, 'visiteur : refusé');
select tests.logout();
select is(tests.visite_de('a.m1'), null, 'membre : rien d''écrit');

select tests.login_as('a.admin');
select throws_ok(format('update platform.memberships set admin_tour_done_at = now() where user_id = %L', tests.id('a.admin')),
  '42501', null, 'admin : aucune écriture directe de la colonne');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 3. L'admin marque SA visite, et seulement la sienne ; la première date reste
-- -----------------------------------------------------------------------------
select ok(tests.visite('a.admin')->>'done_at' is not null, 'admin A : visite marquée');
select ok(tests.visite_de('a.admin') is not null, 'admin A : date enregistrée');
select is(tests.visite_de('b.admin'), null, 'admin B : visite toujours à faire (autre CSE)');
select is(tests.visites_faites(), 1, 'une seule ligne modifiée');

update platform.memberships set admin_tour_done_at = '2026-01-01T00:00:00Z' where user_id = tests.id('a.admin');
select is((tests.visite('a.admin')->>'done_at')::timestamptz, '2026-01-01T00:00:00Z'::timestamptz, 'deuxième appel : la première date est gardée');

-- Lecture : l'admin lit sa visite ; un membre du CSE B ne voit pas le CSE A.
select tests.login_as('a.admin');
select ok((select admin_tour_done_at from platform.memberships where user_id = tests.id('a.admin')) is not null, 'admin A : lit sa visite');
select tests.logout();
select tests.login_as('b.m1');
select is((select count(*)::int from platform.memberships where user_id = tests.id('a.admin')), 0, 'membre B : ne lit rien du CSE A');
select tests.logout();

select * from finish();
rollback;
