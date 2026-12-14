-- =============================================================================
-- T6a — Modules par CSE (catalogue, org_modules, module_enabled, set_org_module)
-- et purges planifiées (fonctions de platform_private et tâches pg_cron).
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- Jeu d'essai : pronos actif sur a ; kollex suspendu sur b (fixtures/platform.psql).
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- Appel en tant que serveur (service_role) : résultat, ou « erreur : <message> ».
create function tests.as_service(p_sql text) returns text
language plpgsql as $$
declare r text;
begin
  execute 'set local role service_role';
  begin
    execute format('select (%s)::text', p_sql) into r;
  exception when others then
    r := 'erreur : ' || sqlerrm;
  end;
  execute 'reset role';
  return r;
end $$;

create function tests.module_row(p_org text, p_module text) returns text
language sql stable as $$
  select case when om.org_id is null then 'absent'
              when om.disabled_at is null then 'actif'
              else 'suspendu' end
    from (select 1) x
    left join platform.org_modules om on om.org_id = tests.id(p_org || '.org') and om.module = p_module
$$;

create function tests.module_audit(p_org text) returns text[]
language sql stable as $$
  select coalesce(array_agg(x order by x), '{}')
    from platform.audit_log l,
         lateral (select l.action || ':' || (l.details ->> 'module') || ':' || coalesce(l.actor_id::text, '-') as x) e
   where l.org_id = tests.id(p_org || '.org') and l.action like '%_module'
$$;

-- =============================================================================
-- 1. Catalogue
-- =============================================================================
select is((select array_agg(code order by code) from platform.modules), array['annonces', 'avantages', 'droits', 'elus', 'idees', 'jargo', 'kollex', 'pronos', 'reunions', 'sondages'],
  'catalogue : annonces (migration 29), avantages (migration 26), droits (migration 34), elus (migration 31), idees (migration 27), jargo (J1), kollex, pronos, reunions (migration 33) et sondages (migration 28)');
-- Taille du catalogue, lue en postgres : les comptes connectés doivent tout lire.
select count(*)::int as nb_modules from platform.modules \gset
select throws_ok($$insert into platform.modules (code, name) values ('Pas Bon', 'X')$$, '23514', null,
  'catalogue : code au format contrôlé');

select tests.login_as('a.m1');
select is((select count(*)::int from platform.modules), :nb_modules, 'compte connecté : lit le catalogue');
select throws_ok($$insert into platform.modules (code, name) values ('essai', 'Essai')$$, '42501', null,
  'compte connecté : aucune écriture dans le catalogue');
select tests.logout();

select tests.login_as('nobody');
select is((select count(*)::int from platform.modules), :nb_modules, 'compte sans CSE : lit le catalogue');
select is((select count(*)::int from platform.org_modules), 0, 'compte sans CSE : aucun module de CSE');
select tests.logout();

select tests.login_anon();
select throws_ok($$select count(*) from platform.modules$$, '42501', null, 'visiteur : catalogue inaccessible');
select throws_ok($$select count(*) from platform.org_modules$$, '42501', null, 'visiteur : modules des CSE inaccessibles');
select tests.logout();

-- =============================================================================
-- 2. Isolation de org_modules
-- =============================================================================
select tests.login_as('a.m1');
select is((select array_agg(module) from platform.org_modules), array['pronos'], 'membre A : voit le module de son CSE');
select is((select count(*)::int from platform.org_modules where org_id = tests.id('b.org')), 0, 'membre A : rien du CSE B');
select throws_ok($$insert into platform.org_modules (org_id, module) values (platform_private.current_org_id(), 'kollex')$$,
  '42501', null, 'membre A : aucune insertion directe');
select throws_ok($$update platform.org_modules set disabled_at = now()$$, '42501', null, 'membre A : aucune modification directe');
select throws_ok($$delete from platform.org_modules$$, '42501', null, 'membre A : aucune suppression directe');
select tests.logout();

select tests.login_as('a.admin');
select throws_ok($$update platform.org_modules set settings = '{}'$$, '42501', null, 'admin A : aucune modification directe non plus');
select tests.logout();

select tests.login_as('b.m1');
select is((select array_agg(module || ':' || (disabled_at is not null)) from platform.org_modules), array['kollex:true'],
  'membre B : voit son module suspendu (ligne gardée)');
select is((select count(*)::int from platform.org_modules where org_id = tests.id('a.org')), 0, 'membre B : rien du CSE A');
select tests.logout();

set local role service_role;
select throws_ok($$select count(*) from platform.org_modules$$, '42501', null, 'serveur : aucune lecture directe');
reset role;

-- =============================================================================
-- 3. module_enabled : CSE de l'appelant, module non suspendu
-- =============================================================================
select tests.login_as('a.m1');
select is(platform_private.module_enabled('pronos'), true, 'membre A : pronos actif');
select is(platform_private.module_enabled('kollex'), false, 'membre A : kollex non activé');
select is(platform_private.module_enabled('inconnu'), false, 'membre A : module inconnu = faux');
select is(platform_private.module_enabled(null), false, 'membre A : null = faux');
select tests.logout();

select tests.login_as('a.admin');
select is(platform_private.module_enabled('pronos'), true, 'admin A : pronos actif');
select tests.logout();

select tests.login_as('b.m1');
select is(platform_private.module_enabled('pronos'), false, 'membre B : pronos non activé (activé sur A seulement)');
select is(platform_private.module_enabled('kollex'), false, 'membre B : kollex suspendu = faux');
select tests.logout();

select tests.login_as('nobody');
select is(platform_private.module_enabled('pronos'), false, 'compte sans CSE : faux');
select tests.logout();

select tests.login_as('super');
select is(platform_private.module_enabled('pronos'), false, 'super-admin sans CSE : faux');
select tests.logout();

select tests.login_anon();
select throws_ok($$select platform_private.module_enabled('pronos')$$, '42501', null, 'visiteur : module_enabled inaccessible');
select tests.logout();

select is(
  (select p.prosecdef::text || ':' || p.provolatile::text || ':' || array_to_string(p.proconfig, ',')
     from pg_proc p where p.oid = 'platform_private.module_enabled(text)'::regprocedure),
  'true:s:search_path=""', 'module_enabled : security definer, stable, search_path vide');

-- =============================================================================
-- 4. set_org_module : service_role seul ; activer, suspendre, réactiver ; journal
-- =============================================================================
select tests.login_anon();
select throws_ok($$select platform.set_org_module('cse-b', 'pronos', true)$$, '42501', null, 'visiteur : set_org_module refusée');
select tests.logout();
select tests.login_as('b.admin');
select throws_ok($$select platform.set_org_module('cse-b', 'pronos', true)$$, '42501', null,
  'admin du CSE : set_org_module refusée (acte commercial)');
select tests.logout();
select tests.login_as('super');
select throws_ok($$select platform.set_org_module('cse-b', 'pronos', true)$$, '42501', null,
  'super-admin connecté : set_org_module refusée (serveur seulement)');
select tests.logout();
select is(tests.module_row('b', 'pronos'), 'absent', 'aucun appel refusé n''a rien changé');

-- Erreurs
select is(tests.as_service($$platform.set_org_module('inconnu', 'pronos', true)$$), 'erreur : CSE introuvable.', 'CSE inconnu');
select is(tests.as_service($$platform.set_org_module('cse-b', 'inconnu', true)$$), 'erreur : Module inconnu.', 'module inconnu');
select is(tests.as_service($$platform.set_org_module('cse-b', 'pronos', null)$$), 'erreur : État invalide : on ou off.', 'état null');

-- Activation (sous-domaine et module normalisés)
select is(tests.as_service($$platform.set_org_module(' CSE-B ', 'Pronos', true)$$), 'true', 'serveur : activation');
select is(tests.module_row('b', 'pronos'), 'actif', 'pronos actif sur B');
select is(tests.as_service($$platform.set_org_module('cse-b', 'pronos', true)$$), 'true', 'activer un module déjà actif : sans effet');
select tests.login_as('b.m1');
select is(platform_private.module_enabled('pronos'), true, 'membre B : pronos désormais actif');
select tests.logout();
select tests.login_as('a.m1');
select is((select count(*)::int from platform.org_modules), 1, 'membre A : toujours son seul module (isolation)');
select tests.logout();

-- Suspension : ligne et réglages gardés
update platform.org_modules set settings = '{"saison": 2027}' where org_id = tests.id('b.org') and module = 'pronos';
select is(tests.as_service($$platform.set_org_module('cse-b', 'pronos', false)$$), 'false', 'serveur : suspension');
select is(tests.module_row('b', 'pronos'), 'suspendu', 'pronos suspendu sur B, ligne gardée');
select is((select settings from platform.org_modules where org_id = tests.id('b.org') and module = 'pronos'),
  '{"saison": 2027}'::jsonb, 'suspension : réglages gardés');
select is(tests.as_service($$platform.set_org_module('cse-b', 'pronos', false)$$), 'false', 'suspendre un module déjà suspendu : sans effet');
select is(tests.as_service($$platform.set_org_module('cse-a', 'kollex', false)$$), 'false', 'suspendre un module jamais activé : sans effet');
select is(tests.module_row('a', 'kollex'), 'absent', 'aucune ligne créée par une suspension');
select tests.login_as('b.m1');
select is(platform_private.module_enabled('pronos'), false, 'membre B : pronos suspendu = faux');
select tests.logout();

-- Réactivation
select is(tests.as_service($$platform.set_org_module('cse-b', 'pronos', true)$$), 'true', 'serveur : réactivation');
select is(tests.module_row('b', 'pronos'), 'actif', 'pronos de nouveau actif');
select is((select settings from platform.org_modules where org_id = tests.id('b.org') and module = 'pronos'),
  '{"saison": 2027}'::jsonb, 'réactivation : réglages retrouvés');
select is(tests.as_service($$platform.set_org_module('cse-b', 'kollex', true)$$), 'true', 'réactivation de kollex (suspendu dans le jeu d''essai)');

-- Journal : activation, suspension, réactivation ; acteur vide (plateforme) ; rien pour les appels sans effet.
-- (Même transaction, donc même horodatage : comparaison triée par texte.)
select is(tests.module_audit('b'),
  array['enable_module:pronos:-', 'resume_module:kollex:-', 'resume_module:pronos:-', 'suspend_module:pronos:-'],
  'journal : activation, suspension, réactivations (identifiants seulement), aucun appel sans effet');
select is(tests.module_audit('a'), '{}'::text[], 'journal du CSE A : rien');

-- =============================================================================
-- 5. Purges (dates simulées par p_now)
-- =============================================================================
-- 5.1 Essais avant connexion : plus de 24 h
insert into platform_private.join_attempts (ip_hash, subdomain, created_at) values
  (repeat('a', 64), 'cse-a', '2027-01-10 10:00+00'),   -- 24 h + 1 s avant
  (repeat('b', 64), 'cse-a', '2027-01-10 10:00:02+00'),-- 24 h - 1 s avant
  (repeat('c', 64), 'cse-a', '2027-01-11 09:00+00');
select is(platform_private.purge_join_attempts('2027-01-11 10:00:01+00'), 1, 'purge des essais : une ligne de plus de 24 h');
select is((select array_agg(left(ip_hash, 1) order by ip_hash) from platform_private.join_attempts
            where created_at >= '2027-01-10'), array['b', 'c'], 'purge des essais : les lignes récentes restent');

-- 5.2 Comptes inutilisés
-- Date simulée : 2027-03-01 ; limite : 7 jours.
create function tests.compte(p_key text, p_marque boolean, p_cree timestamptz, p_connecte timestamptz) returns void
language sql as $$
  insert into auth.users (id, email, created_at, last_sign_in_at, raw_app_meta_data)
  values (tests.new_id(p_key), p_key || '@purge.test', p_cree, p_connecte,
          case when p_marque then '{"provider": "email", "created_by": "hub_join"}'::jsonb
               else '{"provider": "email"}'::jsonb end)
$$;
select tests.compte('p.vieux',      true,  '2027-02-20', null);          -- purgé
select tests.compte('p.limite',     true,  '2027-02-22 00:00:01+00', null); -- 7 jours moins 1 s : gardé
select tests.compte('p.recent',     true,  '2027-02-28', null);          -- gardé (récent)
select tests.compte('p.connecte',   true,  '2027-02-01', '2027-02-02');  -- gardé (connecté)
select tests.compte('p.non_marque', false, '2026-01-01', null);          -- gardé (pas créé par le serveur)
select tests.compte('p.membre',     true,  '2027-02-01', null);          -- gardé (adhésion)
select tests.compte('p.super',      true,  '2027-02-01', null);          -- gardé (super-admin)
insert into platform.memberships (user_id, org_id, role, display_name)
  values (tests.id('p.membre'), tests.id('a.org'), 'member', 'Membre purge');
insert into platform.platform_admins (user_id) values (tests.id('p.super'));
-- Marque écrite dans user_metadata (modifiable par l'utilisateur) : ignorée.
insert into auth.users (id, email, created_at, raw_user_meta_data, raw_app_meta_data)
  values (tests.new_id('p.user_meta'), 'p.user_meta@purge.test', '2027-01-01', '{"created_by": "hub_join"}', '{}');
-- Un essai de code faux rattaché au compte purgé (supprimé avec lui).
insert into platform_private.join_code_failures (user_id) values (tests.id('p.vieux'));

select is(platform_private.purge_unused_accounts('2027-03-01 00:00:00+00'), 1, 'purge des comptes : un seul compte supprimé');
select is((select array_agg(email::text order by email) from auth.users where email like '%@purge.test'),
  array['p.connecte@purge.test', 'p.limite@purge.test', 'p.membre@purge.test', 'p.non_marque@purge.test',
        'p.recent@purge.test', 'p.super@purge.test', 'p.user_meta@purge.test'],
  'purge des comptes : gardés = connecté, moins de 7 jours, non marqué, membre, super-admin, marque dans user_metadata');
select is((select count(*)::int from platform_private.join_code_failures where user_id = tests.id('p.vieux')), 0,
  'purge des comptes : ses lignes liées partent avec lui');
select is((select details from platform.audit_log where action = 'purge_unused_accounts' and org_id is null),
  '{"count": 1}'::jsonb, 'purge des comptes : journalisée (nombre seulement)');
select is(platform_private.purge_unused_accounts('2027-03-01 00:00:00+00'), 0, 'purge des comptes : rien de plus au second passage');
select is((select count(*)::int from platform.audit_log where action = 'purge_unused_accounts'), 1,
  'purge des comptes : aucun journal quand rien n''est supprimé');
select is(platform_private.purge_unused_accounts('2099-01-01'), 2, 'longtemps après : les comptes « limite » et « récent » partent aussi');
select is((select count(*)::int from auth.users where email in ('p.non_marque@purge.test', 'p.super@purge.test', 'p.user_meta@purge.test')), 3,
  'un compte non marqué et un super-admin ne sont jamais purgés');

-- Le rôle qui exécute les tâches (postgres) peut supprimer dans auth.users.
select ok(has_table_privilege('postgres', 'auth.users', 'DELETE'), 'postgres a le droit DELETE sur auth.users');

-- 5.3 Journal : plus de 12 mois
insert into platform.audit_log (org_id, action, created_at) values
  (tests.id('a.org'), 'essai_vieux',  '2026-01-14 23:59:59+00'),
  (tests.id('a.org'), 'essai_limite', '2026-01-15 00:00:01+00');
select is(platform_private.purge_audit_log('2027-01-15 00:00:00+00'), 1, 'purge du journal : une ligne de plus de 12 mois');
select is((select array_agg(action order by action) from platform.audit_log where action like 'essai_%'),
  array['essai_limite'], 'purge du journal : les lignes de moins de 12 mois restent');

-- 5.4 Droits : purges internes, appelables par aucun rôle de l'API
select is(
  (select coalesce(array_agg(p.proname::text order by p.proname), '{}') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'platform_private' and p.proname like 'purge_%'
      and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE')
           or has_function_privilege('service_role', p.oid, 'EXECUTE'))),
  '{}'::text[], 'purges : ni anon, ni authenticated, ni service_role');
select tests.login_as('a.admin');
select throws_ok($$select platform_private.purge_audit_log()$$, '42501', null, 'admin du CSE : purge du journal refusée');
select tests.logout();

-- =============================================================================
-- 6. Tâches pg_cron : nom préfixé platform_, horaire de nuit, appel seul
-- =============================================================================
select is(
  (select array_agg(jobname || ' | ' || schedule || ' | ' || command || ' | ' || username || ' | ' || active order by jobname)
     from cron.job where jobname like 'platform\_%'),
  array['platform_purge_audit_log | 30 1 * * * | select platform_private.purge_audit_log() | postgres | true',
        'platform_purge_join_attempts | 10 1 * * * | select platform_private.purge_join_attempts() | postgres | true',
        'platform_purge_unused_accounts | 20 1 * * * | select platform_private.purge_unused_accounts() | postgres | true'],
  'pg_cron : les 3 tâches de purge, la nuit (01:10–01:30 UTC = 02 h–03 h 30 à Paris), sous postgres');
-- Tâches des modules, préfixées par module (P2 : pronos_recompute, contrôlée dans 61_pronos_points ; K2b : kollex_expire_trades, dans 92_kollex_echanges).
select is((select coalesce(array_agg(jobname::text order by jobname), '{}') from cron.job where jobname not like 'platform\_%'),
  array['kollex_close_gold_tickets', 'kollex_expire_trades', 'pronos_recompute'], 'pg_cron : en dehors du socle, seulement pronos_recompute (P2) et kollex_expire_trades (K2b), et aucune autre tâche');

select * from finish();
rollback;
