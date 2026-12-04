-- =============================================================================
-- HUB — T5b — Migration 5 : fonctions du serveur dans le schéma exposé `platform`
-- -----------------------------------------------------------------------------
-- L'application appelle la base par l'API Supabase (PostgREST), qui n'appelle que
-- les fonctions des schémas exposés (`platform` seulement). En T5a, can_join et
-- record_join_attempt ont été placées par erreur dans `platform_private` (jamais
-- exposé) : même avec la clé secrète, l'application ne pouvait pas les appeler.
--
-- Règle (CLAUDE.md, précisée en T5b) :
--   platform_private = fonctions jamais appelées par l'API (aide RLS, internes) et tables internes ;
--   platform         = toute fonction appelée par l'API, y compris celles réservées à service_role.
--
-- Déplacement seulement : même code, mêmes droits (EXECUTE pour service_role
-- seul ; ni anon ni authenticated). Les tables internes (join_attempts,
-- join_code_failures) et join_right restent dans platform_private : ces fonctions
-- security definer y accèdent avec les droits de leur propriétaire.
-- service_role n'a plus besoin d'accéder à platform_private.
-- Advisors : inchangés (0028/0029 ne concernent que anon et authenticated).
-- Vérifié par supabase/tests/20_org_public.test.sql (liste fermée des fonctions
-- de platform réservées à service_role) et 10_isolation.
-- =============================================================================

alter function platform_private.can_join(text, text, text) set schema platform;
alter function platform_private.record_join_attempt(text, text, interval) set schema platform;

-- Droits explicites (inchangés par le déplacement, réécrits pour être lisibles ici).
revoke execute on function
  platform.can_join(text, text, text),
  platform.record_join_attempt(text, text, interval)
from public, anon, authenticated;
grant execute on function
  platform.can_join(text, text, text),
  platform.record_join_attempt(text, text, interval)
to service_role;

revoke usage on schema platform_private from service_role;
