-- =============================================================================
-- HUB — T2 — Migration 2 : organisations, entités, membres, super-admins,
-- fonctions d'identité et isolation entre CSE
-- -----------------------------------------------------------------------------
-- Repris de Kollex (migrations 1, 2, 10, 15, et audit de sécurité 32 et 34),
-- adapté au schéma `platform`. Correspondance Kollex → HUB : docs/phases/plan-t2.md.
--
-- Double verrou :
--   1. Droits SQL : anon n'a accès à rien ; authenticated peut seulement LIRE
--      (aucune écriture directe : elles passeront par des fonctions security
--      definer en T5) ; service_role : rien en T2 (ajouté avec le premier script
--      serveur).
--   2. Politiques RLS : filtrent les lignes visibles.
--
-- Fonctions d'aide RLS : schéma `platform_private`, NON exposé par l'API
-- (aucun appel /rest/v1/rpc possible). Règle : aide RLS → platform_private ;
-- fonction appelée par l'application (RPC) → platform.
--
-- Notation :  membre = org_id = current_org_id() ; super = is_platform_admin().
-- Les appels sont écrits « (select fonction()) » pour n'être évalués qu'une fois
-- par requête (performances ; advisor « auth_rls_initplan »).
-- Vérifié par supabase/tests/10_isolation.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. CSE
-- -----------------------------------------------------------------------------
create table platform.organizations (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 1 and 120),
  subdomain     text not null unique check (subdomain ~ '^[a-z0-9-]{3,40}$'),
  email_domains text[] not null default '{}',
  settings      jsonb not null default '{}'::jsonb
                check (jsonb_typeof(settings) = 'object'),
  branding      jsonb not null default '{}'::jsonb
                check (jsonb_typeof(branding) = 'object'),
  created_at    timestamptz not null default now()
);

comment on table platform.organizations is
  'CSE clients de la plateforme. Compatible avec organizations de Kollex (sans plan ni launched_at).';
comment on column platform.organizations.email_domains is
  'Domaines d''e-mail autorisés à rejoindre le CSE sans invitation (adresse vérifiée obligatoire).';
comment on column platform.organizations.settings is
  'Réglages communs du CSE (objet JSON). Les réglages propres à un module vont avec le module.';
comment on column platform.organizations.branding is
  'Identité visuelle du CSE (logo, couleurs…), objet JSON.';

-- -----------------------------------------------------------------------------
-- 2. Agences / services (copie de Kollex)
-- -----------------------------------------------------------------------------
create table platform.entities (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  name       text not null,
  created_at timestamptz not null default now(),
  unique (org_id, name),
  unique (id, org_id)
);

-- -----------------------------------------------------------------------------
-- 3. Membres (profiles de Kollex). V1 : un compte = un CSE (clé primaire user_id).
-- -----------------------------------------------------------------------------
create table platform.memberships (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  org_id       uuid not null references platform.organizations (id) on delete cascade,
  role         text not null default 'member' check (role in ('member', 'admin')),
  entity_id    uuid,
  display_name text not null
               check (char_length(display_name) between 1 and 60)
               check (display_name !~ '[[:cntrl:]]' and btrim(display_name) <> ''),
  avatar_url   text,
  last_seen_at timestamptz,
  created_at   timestamptz not null default now(),
  -- Cible des futures clés étrangères composites (user_id, org_id).
  -- Colonnes dans l'ordre (org_id, user_id) : l'index couvre aussi la clé
  -- étrangère vers organizations (advisor « unindexed_foreign_keys »).
  unique (org_id, user_id),
  -- Index de la clé étrangère vers l'entité, déclaré unique (user_id l'est déjà)
  -- pour ne jamais être signalé comme « index inutilisé ».
  unique (entity_id, org_id, user_id),
  -- L'entité doit appartenir au même CSE.
  foreign key (entity_id, org_id) references platform.entities (id, org_id) on delete set null (entity_id)
);

comment on table platform.memberships is
  'Appartenance d''un compte à un CSE, avec son rôle. Compatible avec profiles de Kollex (id → user_id, player → member).';
comment on column platform.memberships.last_seen_at is
  'Dernière connexion. Illisible directement par les membres (audit Kollex O-06) : lecture par fonction dédiée.';

-- Un compte ne change jamais de CSE.
create function platform.memberships_org_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.org_id is distinct from old.org_id then
    raise exception 'Un compte ne peut pas changer de CSE.' using errcode = 'check_violation';
  end if;
  return new;
end
$$;

create trigger memberships_org_immutable
  before update on platform.memberships
  for each row execute function platform.memberships_org_immutable();

-- -----------------------------------------------------------------------------
-- 4. Super-admins (éditeur de la plateforme)
-- -----------------------------------------------------------------------------
create table platform.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 5. Fonctions d'identité (aide RLS) : schéma privé, non exposé par l'API
-- -----------------------------------------------------------------------------
create schema platform_private;

comment on schema platform_private is
  'Fonctions d''aide aux politiques RLS. Jamais exposé par l''API (config.toml, Data API).';

-- Les objets créés plus tard dans ce schéma sont fermés par défaut.
alter default privileges for role postgres in schema platform_private revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema platform_private revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema platform_private revoke execute on functions from public, anon, authenticated;

create function platform_private.current_org_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.org_id from platform.memberships m where m.user_id = auth.uid()
$$;

create function platform_private.is_org_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select m.role = 'admin' from platform.memberships m where m.user_id = auth.uid()), false)
$$;

create function platform_private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from platform.platform_admins pa where pa.user_id = auth.uid())
$$;

comment on function platform_private.current_org_id() is 'CSE du compte connecté (null sans CSE).';
comment on function platform_private.is_org_admin() is 'Vrai si le compte connecté est admin de son CSE.';
comment on function platform_private.is_platform_admin() is 'Vrai si le compte connecté est super-admin.';

-- -----------------------------------------------------------------------------
-- 6. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
-- Fonctions : fermées à tous, puis ouvertes une à une.
revoke execute on all functions in schema platform, platform_private from public, anon, authenticated;

grant usage on schema platform_private to authenticated;
grant execute on function
  platform_private.current_org_id(),
  platform_private.is_org_admin(),
  platform_private.is_platform_admin()
to authenticated;

-- Tables : lecture seule pour authenticated, rien pour anon. Aucune écriture.
revoke all on all tables in schema platform from public, anon, authenticated;
grant select on platform.organizations, platform.entities, platform.platform_admins to authenticated;
-- memberships : colonne par colonne, sans last_seen_at (audit Kollex O-06).
grant select (user_id, org_id, role, entity_id, display_name, avatar_url, created_at)
  on platform.memberships to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Politiques RLS (second verrou) : lecture seulement, aucune politique d'écriture
-- -----------------------------------------------------------------------------
alter table platform.organizations   enable row level security;
alter table platform.entities        enable row level security;
alter table platform.memberships     enable row level security;
alter table platform.platform_admins enable row level security;

-- organizations : membre lit son CSE ; super tout.
create policy organizations_select on platform.organizations for select to authenticated
  using (id = (select platform_private.current_org_id()) or (select platform_private.is_platform_admin()));

-- entities : membres du CSE ; super tout.
create policy entities_select on platform.entities for select to authenticated
  using (org_id = (select platform_private.current_org_id()) or (select platform_private.is_platform_admin()));

-- memberships : annuaire = tous les membres du CSE, admins compris ; super tout.
create policy memberships_select on platform.memberships for select to authenticated
  using (org_id = (select platform_private.current_org_id()) or (select platform_private.is_platform_admin()));

-- platform_admins : chacun voit sa propre ligne ; super tout.
create policy platform_admins_select on platform.platform_admins for select to authenticated
  using (user_id = (select auth.uid()) or (select platform_private.is_platform_admin()));
