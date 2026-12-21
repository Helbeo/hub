-- =============================================================================
-- HUB — Super-admin séparé des clients — Migration 42
-- -----------------------------------------------------------------------------
-- Décision de Lucas (21/12/2026) : la console admin.<domaine> est à lui seul, sans
-- aucun lien ni compte commun avec les espaces des clients.
--
--   • Un compte est SOIT super-admin, SOIT membre d'un client, jamais les deux :
--     deux triggers (memberships, platform_admins) refusent l'autre rôle, quel que soit
--     l'appelant (service_role et postgres compris).
--   • can_join : non pour l'adresse d'un super-admin → la page de connexion d'un CSE ne
--     lui envoie aucun e-mail (même réponse, même délai qu'une adresse inconnue).
--   • create_client / invite_client_admin : adresse d'un super-admin refusée, avec un
--     message lisible (seul un super-admin les appelle).
--
-- Les lignes existantes ne sont pas modifiées : un compte qui a déjà les deux rôles
-- (hub-dev) perd son adhésion à part, après cette migration (plan-superadmin-separe.md).
-- Kollex : aucune colonne modifiée. Divergence signalée : un compte Kollex à la fois
-- super-admin et membre devra être dédoublé à la migration.
-- Vérifié par supabase/tests/33_superadmin_separe.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Un compte = un seul des deux rôles
-- -----------------------------------------------------------------------------
create function platform_private.separate_platform_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Deux ajouts simultanés pour un même compte passent l'un après l'autre.
  perform pg_advisory_xact_lock(hashtextextended('platform_admin:' || new.user_id::text, 0));
  if tg_table_name = 'memberships' then
    if exists (select 1 from platform.platform_admins pa where pa.user_id = new.user_id) then
      raise exception 'Ce compte ne peut pas rejoindre un CSE.' using errcode = 'insufficient_privilege';
    end if;
  elsif exists (select 1 from platform.memberships m where m.user_id = new.user_id) then
    raise exception 'Ce compte est membre d''un client : il ne peut pas être super-admin.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;

comment on function platform_private.separate_platform_admin() is
  'Trigger : un compte est soit super-admin, soit membre d''un client, jamais les deux.';

revoke execute on function platform_private.separate_platform_admin() from public, anon, authenticated, service_role;

create trigger memberships_not_platform_admin
  before insert or update of user_id on platform.memberships
  for each row execute function platform_private.separate_platform_admin();

create trigger platform_admins_not_member
  before insert or update of user_id on platform.platform_admins
  for each row execute function platform_private.separate_platform_admin();

-- -----------------------------------------------------------------------------
-- 2. can_join (migration 6) : jamais pour un super-admin. Droits inchangés.
-- -----------------------------------------------------------------------------
create or replace function platform.can_join(p_subdomain text, p_email text, p_code text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org   uuid;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user  uuid;
  v_mem   uuid;
  v_right record;
begin
  select o.id into v_org from platform.organizations o where o.subdomain = lower(btrim(p_subdomain));
  if v_org is null or v_email = '' then
    return false;
  end if;

  -- Super-admin : jamais sur un CSE (migration 42). Même réponse qu'une adresse inconnue.
  if platform.can_access_platform(v_email) then
    return false;
  end if;

  -- Compte existant : membre de ce CSE → oui ; d'un autre CSE → non.
  select u.id, m.org_id into v_user, v_mem
    from auth.users u left join platform.memberships m on m.user_id = u.id
   where lower(u.email) = v_email
   order by m.org_id is null
   limit 1;
  if v_mem is not null then
    return v_mem = v_org;
  end if;

  select * into v_right
    from platform_private.join_right(v_org, v_email, nullif(upper(btrim(coalesce(p_code, ''))), ''), v_user);
  return v_right.via in ('invitation', 'email_domain');
end
$$;

-- -----------------------------------------------------------------------------
-- 3. Adresse du premier admin (migration 22) : pas celle d'un super-admin.
-- -----------------------------------------------------------------------------
create or replace function platform_private.check_client_admin_email(p_email text, p_org uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Adresse e-mail du premier admin invalide.';
  end if;
  if platform.can_access_platform(v_email) then
    raise exception 'Cette adresse est celle d''un super-admin : elle ne peut pas être membre d''un client. Utilisez une autre adresse.';
  end if;
  if exists (
    select 1 from auth.users u join platform.memberships m on m.user_id = u.id
     where lower(u.email) = v_email and m.org_id is distinct from p_org
  ) then
    raise exception 'Cette adresse est déjà membre d''un autre client : un compte n''a accès qu''à un seul client.';
  end if;
  return v_email;
end
$$;
