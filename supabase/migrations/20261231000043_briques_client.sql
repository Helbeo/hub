-- =============================================================================
-- Briques d'un client (décision de Lucas du 21/12/2026) : deux réglages distincts.
--   • disabled_at (existant) : brique OUVERTE ou non au client. Décision commerciale,
--     prise par le super-admin, à la création (create_client) ou ensuite :
--     platform.set_client_modules(sous-domaine, modules).
--   • hidden_at (nouveau)    : brique ouverte, mais MASQUÉE à tout l'espace par l'admin
--     du CSE : platform.set_module_visible(module, visible). Jamais sur une brique non ouverte.
-- Une brique marche si elle est ouverte ET non masquée : module_enabled, aide RLS
-- commune à tous les schémas de module, vérifie les deux. Les données sont gardées.
--
-- Le masquage survit à une fermeture puis réouverture par le super-admin (comme les réglages).
-- list_clients (inchangée) donne les briques ouvertes, masquées ou non.
--
-- Isolation : set_module_visible ne reçoit aucun CSE, il agit sur celui de l'appelant ;
-- aucune écriture directe (GRANT select seul, inchangé). Nouvelles exceptions advisor 0029
-- (authenticated) : set_client_modules, set_module_visible (docs/phases/plan-briques.md,
-- 10_isolation et 20_org_public). Aucun impact sur la migration de Kollex.
-- Vérifié par supabase/tests/41_briques.test.sql.
-- =============================================================================

alter table platform.org_modules add column hidden_at timestamptz;

comment on table platform.org_modules is
  'Modules d''un CSE. enabled_at : première activation ; disabled_at : fermé par la plateforme (ligne et réglages gardés) ; '
  'hidden_at : masqué par l''admin du CSE. Écrit uniquement par set_org_module, set_client_modules et set_module_visible ; lu par les membres du CSE.';

create or replace function platform_private.module_enabled(p_module text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from platform.org_modules om
     where om.org_id = platform_private.current_org_id()
       and om.module = p_module
       and om.disabled_at is null
       and om.hidden_at is null)
$$;

comment on function platform_private.module_enabled(text) is
  'Vrai si le module est ouvert au CSE du compte connecté et non masqué par son admin. Aide RLS des schémas de module.';

-- -----------------------------------------------------------------------------
-- 1. Super-admin : liste exacte des briques ouvertes à un client
-- -----------------------------------------------------------------------------
create function platform.set_client_modules(p_subdomain text, p_modules text[])
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub     text := lower(btrim(coalesce(p_subdomain, '')));
  v_org     uuid;
  v_modules text[];
  v_bad     text;
begin
  perform platform_private.require_platform_admin();
  if p_modules is null then
    raise exception 'Liste de modules manquante.';
  end if;
  select o.id into v_org from platform.organizations o where o.subdomain = v_sub for update;
  if v_org is null then
    raise exception 'Client introuvable.';
  end if;
  select coalesce(array_agg(distinct m order by m), '{}') into v_modules
    from (select lower(btrim(x)) as m from unnest(p_modules) x) s where m <> '';
  select m into v_bad from unnest(v_modules) m
   where not exists (select 1 from platform.modules pm where pm.code = m) limit 1;
  if v_bad is not null then
    raise exception 'Module inconnu : %.', v_bad;
  end if;
  -- set_org_module ne change (et ne journalise) que ce qui diffère.
  perform platform.set_org_module(v_sub, pm.code, pm.code = any (v_modules)) from platform.modules pm;
  return v_modules;
end
$$;

comment on function platform.set_client_modules(text, text[]) is
  'Super-admin : fixe la liste des modules ouverts à un client (les autres sont suspendus, données gardées). '
  'Journalisé par set_org_module (enable_module, suspend_module, resume_module).';

-- -----------------------------------------------------------------------------
-- 2. Admin du CSE : afficher ou masquer une brique ouverte
-- -----------------------------------------------------------------------------
create function platform.set_module_visible(p_module text, p_visible boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := platform_private.current_org_id();
  v_mod text := lower(btrim(coalesce(p_module, '')));
  v_row platform.org_modules%rowtype;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if p_visible is null then
    raise exception 'État invalide.';
  end if;
  select * into v_row from platform.org_modules om
   where om.org_id = v_org and om.module = v_mod and om.disabled_at is null
   for update;
  if not found then
    raise exception 'Cette brique n''est pas ouverte à votre espace.';
  end if;
  if p_visible and v_row.hidden_at is not null then
    update platform.org_modules om set hidden_at = null where om.org_id = v_org and om.module = v_mod;
    perform platform_private.audit(v_org, 'show_module', jsonb_build_object('module', v_mod));
  elsif not p_visible and v_row.hidden_at is null then
    update platform.org_modules om set hidden_at = now() where om.org_id = v_org and om.module = v_mod;
    perform platform_private.audit(v_org, 'hide_module', jsonb_build_object('module', v_mod));
  end if;
  return p_visible;
end
$$;

comment on function platform.set_module_visible(text, boolean) is
  'Admin du CSE : affiche ou masque, pour tout son espace, un module que la plateforme lui a ouvert. Données gardées. Journalisé.';

-- -----------------------------------------------------------------------------
-- 3. Droits : authenticated (le contrôle du rôle est dans chaque fonction)
-- -----------------------------------------------------------------------------
revoke execute on function
  platform.set_client_modules(text, text[]),
  platform.set_module_visible(text, boolean)
from public, anon, authenticated, service_role;
grant execute on function
  platform.set_client_modules(text, text[]),
  platform.set_module_visible(text, boolean)
to authenticated;
