-- =============================================================================
-- HUB — T1 — Migration 1 : schéma `platform` (vide) et verrouillage de `public`
-- -----------------------------------------------------------------------------
-- Règles du projet (CLAUDE.md) :
--   - rien dans le schéma `public` : un schéma par périmètre (`platform`, puis
--     `pronos`, plus tard `kollek`) ;
--   - GRANT explicites par schéma : rien n'est ouvert « par défaut ».
-- Repris de Kollex : migration 10 (droits retirés sur les objets de `public` et
-- sur ceux créés plus tard) et migration 15 (fonctions non exécutables par
-- défaut). Le HUB va plus loin : anon et authenticated perdent aussi l'accès au
-- schéma `public` lui-même (USAGE), y compris via le pseudo-rôle PUBLIC.
-- Vérifié par supabase/tests/01_schema.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Schéma `public` : fermé aux rôles de l'API (anon, authenticated)
-- -----------------------------------------------------------------------------
-- Accès au schéma lui-même. PUBLIC compris : sans cela, anon et authenticated
-- y entreraient quand même, comme tout rôle de la base.
revoke all on schema public from public, anon, authenticated;

-- Objets qui pourraient déjà s'y trouver.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

-- Objets créés plus tard dans `public` (Supabase les ouvre par défaut à l'API).
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Fonctions : jamais exécutables par défaut, dans aucun schéma (Kollex, migration 15)
-- -----------------------------------------------------------------------------
-- Postgres donne par défaut le droit d'exécuter toute nouvelle fonction à PUBLIC.
-- Chaque fonction appelable depuis le navigateur devra recevoir un GRANT explicite.
alter default privileges for role postgres revoke execute on functions from public;

-- -----------------------------------------------------------------------------
-- 3. Schéma `platform` : socle de la plateforme (tables à partir de T2)
-- -----------------------------------------------------------------------------
create schema platform;

comment on schema platform is
  'Socle de la plateforme HUB : CSE, adhésions, modules, invitations, notifications, journal. '
  'Accès uniquement par GRANT explicites ; RLS sur toutes les tables.';

-- Accès au schéma (et seulement au schéma : aucune table n'est ouverte ici).
-- anon n'y a pas accès : les besoins avant connexion passeront par des fonctions
-- security definer dédiées, accordées une à une (décision T1, voir plan-t1.md).
grant usage on schema platform to authenticated, service_role;

-- Objets créés plus tard dans `platform` : fermés à l'API tant qu'un GRANT
-- explicite ne les ouvre pas.
alter default privileges for role postgres in schema platform revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema platform revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema platform revoke execute on functions from public, anon, authenticated;
