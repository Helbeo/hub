-- =============================================================================
-- T1 — Schémas : `platform` existe, `public` n'expose rien
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
select plan(25);

-- -----------------------------------------------------------------------------
-- Schéma `platform`
-- -----------------------------------------------------------------------------
select has_schema('platform', 'le schéma platform existe');
select tables_are('platform', array['organizations', 'entities', 'memberships', 'platform_admins',
                                    'invitations', 'audit_log', 'invitation_uses', 'modules', 'org_modules',
                                    'events', 'event_registrations', 'announcements']::name[],
  'platform : les tables du socle (T2), invitations et journal (T5a), utilisations (T5d), modules (T6a), événements, annonce, et aucune autre');

select schema_privs_are('platform', 'authenticated', array['USAGE'],
  'authenticated : accès au schéma platform (USAGE seulement)');
select schema_privs_are('platform', 'service_role', array['USAGE'],
  'service_role : accès au schéma platform (USAGE seulement)');
-- T3 : anon reçoit USAGE pour appeler get_org_public ; aucune table ne lui est
-- ouverte (liste fermée de ses droits : 20_org_public).
select schema_privs_are('platform', 'anon', array['USAGE'],
  'anon : accès au schéma platform (USAGE seulement, pour get_org_public)');

-- -----------------------------------------------------------------------------
-- Schéma `platform_private` : fonctions d'aide RLS, jamais exposé par l'API
-- (que platform_private ne figure pas dans les schémas exposés de config.toml est
-- vérifié à chaque lint par scripts/check-exposed-schemas.mjs : SQL ne lit pas ce fichier).
-- -----------------------------------------------------------------------------
select has_schema('platform_private', 'le schéma platform_private existe');
select tables_are('platform_private', array['join_code_failures', 'join_attempts', 'org_removals']::name[],
  'platform_private : limitation des essais (T5a), comptes retirés (T5d), et aucune autre');
select functions_are('platform_private', array['current_org_id', 'is_org_admin', 'is_platform_admin',
                                               'audit', 'new_invitation_code', 'join_right', 'module_enabled',
                                               'purge_join_attempts', 'purge_unused_accounts', 'purge_audit_log',
                                               'subdomain_reserved', 'email_domain_public', 'require_platform_admin',
                                               'check_client_admin_email', 'annonces_photos_quota_ok', 'separate_platform_admin']::name[],
  'platform_private : identité (T2), fonctions internes (T5a), aide RLS des modules et purges (T6a), règles des clients (migration 22), quota de photos d''annonces (migration 37), super-admin séparé (migration 42), jamais appelées par l''API, et aucune autre');
select schema_privs_are('platform_private', 'service_role', array[]::text[],
  'service_role : aucun accès à platform_private (T5b : ses fonctions sont dans platform)');
select schema_privs_are('platform_private', 'anon', array[]::text[],
  'anon : aucun accès à platform_private');

-- pg_graphql reste désactivé : sinon toute table lisible par authenticated serait
-- décrite dans le schéma GraphQL (advisor 0027), et le HUB n'utilise pas GraphQL.
select hasnt_extension('pg_graphql', 'l''extension pg_graphql n''est pas installée');

-- -----------------------------------------------------------------------------
-- Schéma `public` : vide, et fermé aux rôles de l'API
-- -----------------------------------------------------------------------------
select tables_are('public', array[]::name[], 'public : aucune table');
select views_are('public', array[]::name[], 'public : aucune vue');
select materialized_views_are('public', array[]::name[], 'public : aucune vue matérialisée');
select sequences_are('public', array[]::name[], 'public : aucune séquence');
select functions_are('public', array[]::name[], 'public : aucune fonction');

select schema_privs_are('public', 'anon', array[]::text[], 'anon : aucun accès au schéma public');
select schema_privs_are('public', 'authenticated', array[]::text[], 'authenticated : aucun accès au schéma public');
select is(has_schema_privilege('public', 'public', 'USAGE'), false,
  'PUBLIC (tout rôle) : plus d''accès implicite au schéma public');

-- -----------------------------------------------------------------------------
-- Objets créés plus tard : fermés par défaut (créés ici, annulés au rollback)
-- -----------------------------------------------------------------------------
create table public.t1_essai (id int);
create function public.t1_essai_fn() returns int language sql as 'select 1';
create table platform.t1_essai (id int);
create function platform.t1_essai_fn() returns int language sql as 'select 1';

select is(
  has_table_privilege('anon', 'public.t1_essai', 'select')
    or has_table_privilege('authenticated', 'public.t1_essai', 'select'),
  false, 'nouvelle table dans public : fermée à anon et authenticated');
select is(
  has_function_privilege('anon', 'public.t1_essai_fn()', 'execute')
    or has_function_privilege('authenticated', 'public.t1_essai_fn()', 'execute'),
  false, 'nouvelle fonction dans public : non exécutable par anon et authenticated');
select table_privs_are('platform', 't1_essai', 'anon', array[]::text[],
  'nouvelle table dans platform : aucun droit pour anon');
select table_privs_are('platform', 't1_essai', 'authenticated', array[]::text[],
  'nouvelle table dans platform : aucun droit pour authenticated sans GRANT explicite');
select function_privs_are('platform', 't1_essai_fn', array[]::text[], 'anon', array[]::text[],
  'nouvelle fonction dans platform : non exécutable par anon');
select function_privs_are('platform', 't1_essai_fn', array[]::text[], 'authenticated', array[]::text[],
  'nouvelle fonction dans platform : non exécutable par authenticated sans GRANT explicite');

select * from finish();
rollback;
