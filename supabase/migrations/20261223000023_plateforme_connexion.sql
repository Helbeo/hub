-- =============================================================================
-- HUB — Plateforme — Migration 23 : connexion à l'espace de la plateforme
-- -----------------------------------------------------------------------------
-- Demande de Lucas (08/12/2026) : l'espace super-admin n'est rattaché à aucun CSE ;
-- il est « au-dessus de tous » : admin.<domaine> (src/app/plateforme, src/proxy.ts).
-- Sa page de connexion n'envoie l'e-mail (lien + code) qu'aux super-admins, avec la
-- même réponse et le même délai pour toute autre adresse (aucune énumération,
-- comme can_join pour un CSE, T6d).
--
--   • platform.can_access_platform(adresse)  service_role SEUL : vrai si un compte
--     de cette adresse est super-admin (platform.platform_admins). Ne consomme rien,
--     ne crée aucun compte.
--
-- Fonction réservée au serveur, ajoutée à la liste fermée de 10_isolation et de
-- 20_org_public (règle de CLAUDE.md). Aucun impact sur Kollex.
-- Vérifié par supabase/tests/29_plateforme.test.sql.
-- =============================================================================

create function platform.can_access_platform(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.users u join platform.platform_admins pa on pa.user_id = u.id
     where lower(u.email) = nullif(lower(btrim(coalesce(p_email, ''))), '')
  )
$$;

comment on function platform.can_access_platform(text) is
  'Serveur (service_role) : vrai si cette adresse est celle d''un super-admin (connexion à admin.<domaine>).';

revoke execute on function platform.can_access_platform(text) from public, anon, authenticated, service_role;
grant execute on function platform.can_access_platform(text) to service_role;
