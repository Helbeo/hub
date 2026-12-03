-- =============================================================================
-- HUB — T3 — Migration 3 : informations publiques d'un CSE (avant connexion)
-- -----------------------------------------------------------------------------
-- Reprise de get_org_public de Kollex (migration 20), adaptée au schéma `platform`.
--
-- Appelée par le proxy (src/proxy.ts) et par les pages, AVANT toute connexion :
-- le visiteur (anon) doit savoir si le CSE du sous-domaine existe et voir son nom.
-- Elle ne renvoie que name, subdomain et branding : jamais settings, email_domains
-- ni l'identifiant interne.
--
-- Exceptions voulues aux advisors 0028 « Public Can Execute SECURITY DEFINER
-- Function » (anon) et 0029 « Signed-In Users Can Execute SECURITY DEFINER
-- Function » (authenticated) : la fonction est dans `platform` (exposé par
-- l'API) parce que l'application l'appelle (règle : fonction appelée par l'app
-- → platform ; aide RLS → platform_private), et elle n'expose que des données
-- publiques, les mêmes pour les deux rôles. Règle : 0028/0029 acceptées
-- uniquement pour les fonctions de lecture publique listées nommément dans
-- docs/phases/plan-t3.md (aujourd'hui : get_org_public).
--
-- Conséquence : anon reçoit l'accès au schéma `platform` (USAGE), refusé en T1.
-- USAGE ne donne accès à aucune table : les droits restent accordés objet par
-- objet. Vérifié par supabase/tests/20_org_public.test.sql (anon ne peut
-- exécuter QUE get_org_public, et n'a aucun droit sur aucune table, séquence ou
-- vue de platform).
-- =============================================================================

create function platform.get_org_public(p_subdomain text)
returns table (name text, subdomain text, branding jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name, o.subdomain, o.branding
    from platform.organizations o
   where o.subdomain = lower(trim(p_subdomain))
$$;

comment on function platform.get_org_public(text) is
  'Nom, sous-domaine et identité visuelle d''un CSE, lisibles avant connexion. Aucune ligne si le CSE n''existe pas.';

-- Fermée à tous, puis ouverte aux deux rôles de l'API.
revoke execute on function platform.get_org_public(text) from public, anon, authenticated;
grant execute on function platform.get_org_public(text) to anon, authenticated;

-- Accès au schéma pour anon (et seulement au schéma).
grant usage on schema platform to anon;
