-- =============================================================================
-- T3 — platform.get_org_public et droits du visiteur non connecté (anon)
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- 1. La fonction : security definer, stable, search_path vide, 3 colonnes
-- -----------------------------------------------------------------------------
select is(
  (select p.prosecdef::text || ':' || p.provolatile::text || ':' || array_to_string(p.proconfig, ',')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'platform' and p.proname = 'get_org_public'),
  'true:s:search_path=""',
  'get_org_public : security definer, stable, search_path vide');

select is(
  (select array_agg(a.name order by a.ord)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
          unnest(p.proargnames, p.proargmodes) with ordinality as a(name, mode, ord)
    where n.nspname = 'platform' and p.proname = 'get_org_public' and a.mode = 't'),
  array['name', 'subdomain', 'branding', 'kind']::text[],
  'get_org_public : renvoie name, subdomain, branding, kind (migration 22) et rien d''autre');

-- -----------------------------------------------------------------------------
-- 2. Visiteur non connecté (anon)
-- -----------------------------------------------------------------------------
select tests.login_anon();

select results_eq(
  $$select name, subdomain, branding from platform.get_org_public('cse-a')$$,
  $$values ('CSE a'::text, 'cse-a'::text, '{"couleur": "#000000"}'::jsonb)$$,
  'anon : CSE existant → son nom, son sous-domaine et son identité visuelle');

select is(
  (select array_agg(k order by k)
     from platform.get_org_public('cse-b') r, jsonb_object_keys(to_jsonb(r)) k),
  array['branding', 'kind', 'name', 'subdomain']::text[],
  'anon : ni settings, ni email_domains, ni identifiant dans la réponse');

select is((select count(*)::int from platform.get_org_public('inconnu')), 0, 'anon : sous-domaine inconnu → aucune ligne');
select is((select count(*)::int from platform.get_org_public('')), 0, 'anon : sous-domaine vide → aucune ligne');
select is((select count(*)::int from platform.get_org_public(null)), 0, 'anon : sous-domaine null → aucune ligne');
select is((select count(*)::int from platform.get_org_public('%')), 0, 'anon : joker « % » → aucune ligne (égalité stricte)');
select is((select subdomain from platform.get_org_public('  CSE-A ')), 'cse-a', 'anon : majuscules et espaces normalisés');

select tests.logout();

-- -----------------------------------------------------------------------------
-- 3. Compte connecté : même réponse (informations publiques, quel que soit son CSE)
-- -----------------------------------------------------------------------------
select tests.login_as('a.m1');
select is((select name from platform.get_org_public('cse-b')), 'CSE b', 'compte connecté : appel possible');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 4. Liste fermée des droits de anon dans platform
--    (toute ouverture future, même sur un objet ajouté plus tard, casse ce test)
-- -----------------------------------------------------------------------------
select is(
  (select coalesce(array_agg(p.proname::text order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'platform' and has_function_privilege('anon', p.oid, 'EXECUTE')),
  array['get_org_public']::text[],
  'anon : exactement une fonction de platform exécutable, get_org_public');

-- Tables, vues, vues matérialisées, tables étrangères : aucun droit, ni sur la
-- relation ni sur une colonne.
select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'platform' and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and (has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
           or has_any_column_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES'))),
  '{}'::text[],
  'anon : aucun droit sur aucune table ni vue de platform');

select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'platform'
      -- case : has_sequence_privilege n'est évalué que sur des séquences.
      and case when c.relkind = 'S' then has_sequence_privilege('anon', c.oid, 'USAGE, SELECT, UPDATE') else false end),
  '{}'::text[],
  'anon : aucun droit sur aucune séquence de platform');

-- Le contrôle porte bien sur quelque chose (au moins les 4 tables du socle).
select cmp_ok(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'platform' and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')),
  '>=', 4, 'contrôle des droits de anon : porte sur toutes les relations de platform');

select schema_privs_are('platform', 'anon', array['USAGE'], 'anon : USAGE seul sur platform (pas CREATE)');

-- -----------------------------------------------------------------------------
-- 5. Règle advisors 0028/0029 (plan-t3.md, étendue par plan-t5a.md) : les
--    fonctions security definer de platform (exposé par l'API) exécutables par
--    anon ou authenticated sont uniquement les exceptions listées nommément.
--    Ajouter une fonction ici = la documenter dans le plan de la tâche.
--    0028 (anon) : get_org_public seule. 0029 (authenticated) : les quatre.
-- -----------------------------------------------------------------------------
select is(
  (select coalesce(array_agg(p.proname::text order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'platform' and p.prosecdef
      and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'))),
  array['create_client', 'create_invitation', 'delete_client', 'delete_event', 'finish_admin_tour', 'get_org_public', 'invite_client_admin', 'join_org', 'list_clients', 'remove_member', 'revoke_invitation', 'save_event', 'set_announcement', 'set_client_modules', 'set_module_visible', 'set_registration']::text[],
  'advisors 0028/0029 : seules les exceptions listées (get_org_public, join_org, create_invitation, revoke_invitation, remove_member, save_event, delete_event, set_registration, set_announcement, list_clients, create_client, invite_client_admin, finish_admin_tour, delete_client, set_client_modules, set_module_visible)');
select is(
  (select coalesce(array_agg(p.proname::text order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'platform' and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE')),
  array['get_org_public']::text[],
  'advisor 0028 (anon) : get_org_public seule');

-- Fonctions de platform réservées au serveur (service_role seul, ni anon ni
-- authenticated) : liste fermée (règle de CLAUDE.md, T5b).
select is(
  (select coalesce(array_agg(p.proname::text order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'platform' and has_function_privilege('service_role', p.oid, 'EXECUTE')
      and not has_function_privilege('anon', p.oid, 'EXECUTE')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  array['can_access_platform', 'can_join', 'count_join_attempts', 'invite_admin', 'record_join_attempt', 'set_org_module']::text[],
  'fonctions de platform réservées à service_role : exactement can_join, record_join_attempt, set_org_module (T6a), invite_admin (T6b), can_access_platform (migration 23) et count_join_attempts (migration 35)');
select is(
  (select coalesce(array_agg(p.proname::text order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'platform' and p.proname in ('can_join', 'record_join_attempt', 'set_org_module', 'invite_admin', 'count_join_attempts')
      and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'))),
  '{}'::text[],
  'can_join, record_join_attempt, set_org_module, invite_admin et count_join_attempts : ni anon ni authenticated');

-- Le contrôle détecte une ouverture (objet créé ici, annulé au rollback).
create table platform.t3_essai (id int);
grant select on platform.t3_essai to anon;
select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'platform' and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and (has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
           or has_any_column_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES'))),
  array['t3_essai']::text[],
  'essai : une table ouverte à anon serait bien détectée');

select * from finish();
rollback;
