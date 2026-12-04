-- =============================================================================
-- HUB — T6a — Migration 7 : modules par CSE et purges planifiées (pg_cron)
-- -----------------------------------------------------------------------------
-- Modules :
--   • platform.modules       catalogue (pronos, kollex) ; lecture : comptes connectés ;
--                            écriture : par migration seulement.
--   • platform.org_modules   modules d'un CSE (activé le…, suspendu le…, réglages) ;
--                            lecture : membres de leur CSE ; aucune écriture directe.
--   • platform_private.module_enabled(p_module)  aide RLS des futurs schémas de
--                            module : module actif (non suspendu) pour le CSE de l'appelant.
--   • platform.set_org_module(sous-domaine, module, on/off)  service_role SEUL :
--                            activer un module est un acte commercial, pas une action
--                            d'admin du CSE. « off » SUSPEND (disabled_at) : la ligne et
--                            ses réglages sont gardés ; « on » réactive. Journalisé.
--     Pas de rôles par module pour l'instant (avec PRONOS si besoin : plan-t6a.md).
--
-- Purges (fonctions internes de platform_private, testées avec une date simulée ;
-- chaque tâche pg_cron ne fait que les appeler) :
--   • purge_join_attempts     essais avant connexion de plus de 24 h ;
--   • purge_unused_accounts   comptes créés par le serveur (app_metadata.created_by =
--                             'hub_join'), sans adhésion, jamais connectés, de plus de
--                             7 jours, non super-admins ;
--   • purge_audit_log         journal de plus de 12 mois.
-- Tâches : tous les jours, la nuit à Paris. pg_cron compte en UTC sur Supabase :
-- 01:10, 01:20, 01:30 UTC = 02 h–02 h 30 en hiver, 03 h–03 h 30 en été.
-- Elles s'exécutent sous le rôle qui les programme (postgres, celui des migrations),
-- qui a le droit DELETE sur auth.users (vérifié sur hub-dev ; contrôlé par pgTAP).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Catalogue des modules
-- -----------------------------------------------------------------------------
create table platform.modules (
  code       text primary key check (code ~ '^[a-z][a-z0-9_]{1,30}$'),
  name       text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now()
);

comment on table platform.modules is
  'Catalogue des modules du HUB. Écrit par migration seulement ; lu par les comptes connectés.';

insert into platform.modules (code, name) values
  ('pronos', 'PRONOS'),
  ('kollex', 'Kollex');

-- -----------------------------------------------------------------------------
-- 2. Modules d'un CSE
-- -----------------------------------------------------------------------------
create table platform.org_modules (
  org_id      uuid not null references platform.organizations (id) on delete cascade,
  module      text not null references platform.modules (code),
  enabled_at  timestamptz not null default now(),
  disabled_at timestamptz,
  settings    jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  primary key (org_id, module)
);

create index org_modules_module_idx on platform.org_modules (module);

comment on table platform.org_modules is
  'Modules d''un CSE. enabled_at : première activation ; disabled_at : suspension (ligne et réglages gardés). '
  'Écrit uniquement par set_org_module (service_role) ; lu par les membres du CSE.';

-- -----------------------------------------------------------------------------
-- 3. Aide RLS : module actif pour le CSE de l'appelant
-- -----------------------------------------------------------------------------
create function platform_private.module_enabled(p_module text)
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
       and om.disabled_at is null)
$$;

comment on function platform_private.module_enabled(text) is
  'Vrai si le module est actif (non suspendu) pour le CSE du compte connecté. Aide RLS des schémas de module.';

-- -----------------------------------------------------------------------------
-- 4. Activation, suspension, réactivation (service_role seul)
-- -----------------------------------------------------------------------------
-- Renvoie l'état final. Rien ne change (ni journal) si l'état demandé est déjà là.
-- Journal (org_id du CSE, actor_id vide : action plateforme) :
--   enable_module {module}   première activation
--   suspend_module {module}  suspension
--   resume_module {module}   réactivation
create function platform.set_org_module(p_subdomain text, p_module text, p_enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_mod text := lower(btrim(coalesce(p_module, '')));
  v_row platform.org_modules%rowtype;
begin
  if p_enabled is null then
    raise exception 'État invalide : on ou off.';
  end if;
  -- Verrou du CSE : deux appels simultanés passent l'un après l'autre.
  select o.id into v_org from platform.organizations o
   where o.subdomain = lower(btrim(coalesce(p_subdomain, '')))
   for update;
  if v_org is null then
    raise exception 'CSE introuvable.';
  end if;
  if not exists (select 1 from platform.modules m where m.code = v_mod) then
    raise exception 'Module inconnu.';
  end if;

  select * into v_row from platform.org_modules om where om.org_id = v_org and om.module = v_mod;
  if p_enabled then
    if not found then
      insert into platform.org_modules (org_id, module) values (v_org, v_mod);
      perform platform_private.audit(v_org, 'enable_module', jsonb_build_object('module', v_mod));
    elsif v_row.disabled_at is not null then
      update platform.org_modules om set disabled_at = null where om.org_id = v_org and om.module = v_mod;
      perform platform_private.audit(v_org, 'resume_module', jsonb_build_object('module', v_mod));
    end if;
  elsif found and v_row.disabled_at is null then
    update platform.org_modules om set disabled_at = now() where om.org_id = v_org and om.module = v_mod;
    perform platform_private.audit(v_org, 'suspend_module', jsonb_build_object('module', v_mod));
  end if;
  return p_enabled;
end
$$;

comment on function platform.set_org_module(text, text, boolean) is
  'Serveur (service_role) : active, suspend ou réactive un module pour un CSE. Journalisé. Acte commercial, pas une action d''admin du CSE.';

-- -----------------------------------------------------------------------------
-- 5. Purges (internes : aucun rôle de l'API). p_now simule la date dans les tests.
-- -----------------------------------------------------------------------------
create function platform_private.purge_join_attempts(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_n integer;
begin
  delete from platform_private.join_attempts a where a.created_at < p_now - interval '24 hours';
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

create function platform_private.purge_unused_accounts(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_n integer;
begin
  delete from auth.users u
   where u.raw_app_meta_data ->> 'created_by' = 'hub_join'
     and u.last_sign_in_at is null
     and u.created_at < p_now - interval '7 days'
     and not exists (select 1 from platform.memberships m where m.user_id = u.id)
     and not exists (select 1 from platform.platform_admins pa where pa.user_id = u.id);
  get diagnostics v_n = row_count;
  -- Journal : le nombre seulement, jamais d'identifiant ni d'adresse.
  if v_n > 0 then
    perform platform_private.audit(null, 'purge_unused_accounts', jsonb_build_object('count', v_n));
  end if;
  return v_n;
end
$$;

create function platform_private.purge_audit_log(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_n integer;
begin
  delete from platform.audit_log l where l.created_at < p_now - interval '12 months';
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

comment on function platform_private.purge_join_attempts(timestamptz) is
  'Tâche platform_purge_join_attempts : supprime les essais avant connexion de plus de 24 h.';
comment on function platform_private.purge_unused_accounts(timestamptz) is
  'Tâche platform_purge_unused_accounts : supprime les comptes créés par le serveur (created_by = hub_join), '
  'sans adhésion, jamais connectés, de plus de 7 jours, non super-admins.';
comment on function platform_private.purge_audit_log(timestamptz) is
  'Tâche platform_purge_audit_log : supprime les lignes du journal de plus de 12 mois.';

-- -----------------------------------------------------------------------------
-- 6. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
revoke all on platform.modules, platform.org_modules from public, anon, authenticated, service_role;
grant select on platform.modules, platform.org_modules to authenticated;

revoke execute on function
  platform_private.module_enabled(text),
  platform.set_org_module(text, text, boolean),
  platform_private.purge_join_attempts(timestamptz),
  platform_private.purge_unused_accounts(timestamptz),
  platform_private.purge_audit_log(timestamptz)
from public, anon, authenticated, service_role;

grant execute on function platform_private.module_enabled(text) to authenticated;
grant execute on function platform.set_org_module(text, text, boolean) to service_role;

-- -----------------------------------------------------------------------------
-- 7. Politiques RLS (second verrou) : lecture seulement
-- -----------------------------------------------------------------------------
alter table platform.modules     enable row level security;
alter table platform.org_modules enable row level security;

create policy modules_select on platform.modules for select to authenticated
  using (true);

-- Membres de leur CSE ; super-admin tout (comme les autres tables du socle).
create policy org_modules_select on platform.org_modules for select to authenticated
  using (org_id = (select platform_private.current_org_id()) or (select platform_private.is_platform_admin()));

-- -----------------------------------------------------------------------------
-- 8. Tâches planifiées (pg_cron)
-- -----------------------------------------------------------------------------
create extension if not exists pg_cron;

-- cron.schedule remplace une tâche existante du même nom : relançable sans doublon.
select cron.schedule('platform_purge_join_attempts',   '10 1 * * *', 'select platform_private.purge_join_attempts()');
select cron.schedule('platform_purge_unused_accounts', '20 1 * * *', 'select platform_private.purge_unused_accounts()');
select cron.schedule('platform_purge_audit_log',       '30 1 * * *', 'select platform_private.purge_audit_log()');
