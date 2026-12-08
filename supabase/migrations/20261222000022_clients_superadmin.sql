-- =============================================================================
-- HUB — Clients — Migration 22 : type de client (CSE ou société) et ouverture
-- d'un client par un super-admin, depuis l'application (/superadmin)
-- -----------------------------------------------------------------------------
-- Demande de Lucas (08/12/2026) : un espace super-admin pour créer les clients,
-- de type « CSE » ou « société » ; la création leur ouvre l'accès au HUB.
-- Décision (08/12/2026) : le type est enregistré, et les écrans des salariés
-- disent « entreprise » au lieu de « CSE » pour une société. Mêmes fonctions.
--
--   • platform.organizations.kind      'cse' (défaut) ou 'societe'
--   • platform.get_org_public          renvoie aussi kind (textes de la page de
--                                      connexion, avant connexion)
--   • platform.list_clients()          super-admin : tous les clients, résumé
--   • platform.create_client(…)        super-admin : les quatre étapes de
--                                      docs/ouvrir-un-cse.md en une transaction
--                                      (client, domaines, modules, premier admin)
--   • platform.invite_client_admin(…)  super-admin : nouvelle invitation admin
--                                      (la première a expiré, mauvaise adresse…)
--
-- Changement de règle (docs/phases/plan-clients.md) : jusqu'ici, ouvrir un client
-- et inviter son premier admin était réservé au serveur (invite_admin,
-- set_org_module : service_role). Les trois nouvelles fonctions sont appelables
-- par authenticated, et vérifient elles-mêmes que le compte est super-admin
-- (platform_private.is_platform_admin), comme l'Éditeur des scores (migration 15).
-- invite_admin et set_org_module restent réservées au serveur : elles sont
-- appelées ici par la fonction (propriétaire postgres), jamais par l'API.
-- Nouvelles exceptions advisor 0029 (authenticated) : list_clients, create_client,
-- invite_client_admin, contrôlées par 10_isolation et 20_org_public.
--
-- Kollex : organizations n'a pas de colonne équivalente à kind. Divergence
-- signalée (plan-clients.md) : à la migration, les CSE de Kollex reçoivent
-- kind = 'cse' (valeur par défaut) ; aucun autre changement.
-- Vérifié par supabase/tests/28_clients.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Type de client
-- -----------------------------------------------------------------------------
alter table platform.organizations
  add column kind text not null default 'cse' check (kind in ('cse', 'societe'));

comment on column platform.organizations.kind is
  'Type de client : cse (comité social et économique) ou societe (entreprise cliente en direct). '
  'Change seulement les textes des écrans (« CSE » / « entreprise »). Absent de Kollex : cse à la migration.';

-- -----------------------------------------------------------------------------
-- 2. get_org_public : + kind (donnée publique, comme le nom)
--    Le type de retour change : la fonction est recréée, avec les mêmes droits.
-- -----------------------------------------------------------------------------
drop function platform.get_org_public(text);

create function platform.get_org_public(p_subdomain text)
returns table (name text, subdomain text, branding jsonb, kind text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name, o.subdomain, o.branding, o.kind
    from platform.organizations o
   where o.subdomain = lower(trim(p_subdomain))
$$;

comment on function platform.get_org_public(text) is
  'Nom, sous-domaine, identité visuelle et type d''un client, lisibles avant connexion. Aucune ligne si le client n''existe pas.';

revoke execute on function platform.get_org_public(text) from public, anon, authenticated, service_role;
grant execute on function platform.get_org_public(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Règles internes (aucun rôle de l'API)
-- -----------------------------------------------------------------------------
-- Sous-domaines réservés : services, pages et noms qui prêteraient à confusion.
create function platform_private.subdomain_reserved(p_subdomain text)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select p_subdomain = any (array[
    'www', 'api', 'app', 'admin', 'superadmin', 'auth', 'hub', 'mail', 'smtp', 'static',
    'assets', 'cdn', 'status', 'support', 'aide', 'help', 'dev', 'staging', 'prod', 'test',
    'demo', 'connexion', 'login', 'kollex', 'kollek', 'pronos', 'jargo', 'bressia'
  ])
$$;

-- Domaines e-mail grand public : toute personne peut y avoir une adresse, ils ne
-- désignent donc jamais les salariés d'un client (docs/ouvrir-un-cse.md, étape 2).
create function platform_private.email_domain_public(p_domain text)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select p_domain = any (array[
    'gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.fr', 'outlook.com', 'outlook.fr',
    'live.com', 'live.fr', 'msn.com', 'yahoo.com', 'yahoo.fr', 'icloud.com', 'me.com', 'mac.com',
    'aol.com', 'orange.fr', 'wanadoo.fr', 'free.fr', 'sfr.fr', 'neuf.fr', 'bbox.fr', 'laposte.net',
    'gmx.fr', 'gmx.com', 'proton.me', 'protonmail.com', 'yandex.com', 'mail.com'
  ])
$$;

-- Refus si l'appelant n'est pas super-admin (même message partout).
create function platform_private.require_platform_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(platform_private.is_platform_admin(), false) then
    raise exception 'Action réservée aux super-admins.' using errcode = 'insufficient_privilege';
  end if;
end
$$;

-- Adresse du premier admin : forme valide, et pas déjà membre d'un AUTRE client
-- (un compte = un client en v1 : join_org le refuserait le jour de la connexion).
create function platform_private.check_client_admin_email(p_email text, p_org uuid)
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
  if exists (
    select 1 from auth.users u join platform.memberships m on m.user_id = u.id
     where lower(u.email) = v_email and m.org_id is distinct from p_org
  ) then
    raise exception 'Cette adresse est déjà membre d''un autre client : un compte n''a accès qu''à un seul client.';
  end if;
  return v_email;
end
$$;

revoke execute on function
  platform_private.subdomain_reserved(text),
  platform_private.email_domain_public(text),
  platform_private.require_platform_admin(),
  platform_private.check_client_admin_email(text, uuid)
from public, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Liste des clients (super-admin)
-- -----------------------------------------------------------------------------
create function platform.list_clients()
returns table (
  id uuid, kind text, name text, subdomain text, branding jsonb, email_domains text[],
  created_at timestamptz, modules text[], members integer, admins integer,
  pending_admin_email text, pending_admin_expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform platform_private.require_platform_admin();
  return query
    select o.id, o.kind, o.name, o.subdomain, o.branding, o.email_domains, o.created_at,
           coalesce((select array_agg(om.module order by om.module) from platform.org_modules om
                      where om.org_id = o.id and om.disabled_at is null), '{}'),
           (select count(*)::integer from platform.memberships m where m.org_id = o.id),
           (select count(*)::integer from platform.memberships m where m.org_id = o.id and m.role = 'admin'),
           i.email, i.expires_at
      from platform.organizations o
      left join lateral (
        -- Dernière invitation admin encore utilisable.
        select x.email, x.expires_at from platform.invitations x
         where x.org_id = o.id and x.role = 'admin' and x.used_at is null and x.revoked_at is null
           and (x.expires_at is null or x.expires_at > now())
         order by x.created_at desc limit 1
      ) i on true
     order by o.created_at desc, o.subdomain;
end
$$;

comment on function platform.list_clients() is
  'Super-admin : tous les clients, avec leurs modules actifs, leur nombre de membres et d''admins, '
  'et l''invitation admin en cours.';

-- -----------------------------------------------------------------------------
-- 5. Ouvrir un client (super-admin) : docs/ouvrir-un-cse.md, en une transaction
-- -----------------------------------------------------------------------------
create function platform.create_client(
  p_kind text, p_name text, p_subdomain text, p_color text,
  p_email_domains text[], p_modules text[], p_admin_email text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind      text := lower(btrim(coalesce(p_kind, '')));
  v_name      text := btrim(coalesce(p_name, ''));
  v_sub       text := lower(btrim(coalesce(p_subdomain, '')));
  v_color     text := lower(btrim(coalesce(p_color, '')));
  v_domains   text[];
  v_modules   text[];
  v_bad       text;
  v_email     text;
  v_org       uuid;
  v_invite    jsonb;
begin
  perform platform_private.require_platform_admin();

  if v_kind not in ('cse', 'societe') then
    raise exception 'Type de client invalide : CSE ou société.';
  end if;
  if char_length(v_name) not between 1 and 120 or v_name ~ '[[:cntrl:]]' then
    raise exception 'Nom invalide : 1 à 120 caractères, sans retour à la ligne.';
  end if;
  if v_sub !~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$' or v_sub ~ '--' then
    raise exception 'Sous-domaine invalide : 3 à 40 lettres minuscules, chiffres ou tirets (ni au début, ni à la fin, ni deux de suite).';
  end if;
  if platform_private.subdomain_reserved(v_sub) then
    raise exception 'Ce sous-domaine est réservé : choisissez-en un autre.';
  end if;
  if v_color !~ '^#[0-9a-f]{6}$' then
    raise exception 'Couleur invalide : format #rrggbb.';
  end if;

  -- Domaines : minuscules, sans « @ », sans doublon.
  select coalesce(array_agg(distinct d order by d), '{}') into v_domains
    from (select lower(btrim(ltrim(btrim(x), '@'))) as d from unnest(coalesce(p_email_domains, '{}')) x) s
   where d <> '';
  if cardinality(v_domains) > 20 then
    raise exception 'Vingt domaines e-mail au plus.';
  end if;
  select d into v_bad from unnest(v_domains) d
   where d !~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$' limit 1;
  if v_bad is not null then
    raise exception 'Domaine e-mail invalide : %.', v_bad;
  end if;
  select d into v_bad from unnest(v_domains) d where platform_private.email_domain_public(d) limit 1;
  if v_bad is not null then
    raise exception 'Le domaine % est un domaine grand public : n''importe qui pourrait rejoindre le client.', v_bad;
  end if;

  -- Modules : du catalogue, sans doublon (au moins un n'est pas exigé).
  select coalesce(array_agg(distinct m order by m), '{}') into v_modules
    from (select lower(btrim(x)) as m from unnest(coalesce(p_modules, '{}')) x) s where m <> '';
  select m into v_bad from unnest(v_modules) m
   where not exists (select 1 from platform.modules pm where pm.code = m) limit 1;
  if v_bad is not null then
    raise exception 'Module inconnu : %.', v_bad;
  end if;

  v_email := platform_private.check_client_admin_email(p_admin_email, null);

  -- 1 et 2. Le client et ses domaines.
  begin
    insert into platform.organizations (kind, name, subdomain, email_domains, branding)
    values (v_kind, v_name, v_sub, v_domains, jsonb_build_object('couleur', v_color))
    returning id into v_org;
  exception when unique_violation then
    raise exception 'Ce sous-domaine est déjà pris par un autre client.';
  end;
  perform platform_private.audit(v_org, 'create_org',
    jsonb_build_object('kind', v_kind, 'subdomain', v_sub, 'email_domains', to_jsonb(v_domains)));

  -- 3. Modules (journalisés enable_module par set_org_module).
  perform platform.set_org_module(v_sub, m, true) from unnest(v_modules) m;

  -- 4. Premier admin : invitation nominative admin, 30 jours (journalisée invite_admin).
  v_invite := platform.invite_admin(v_sub, v_email);

  return jsonb_build_object(
    'org_id', v_org, 'subdomain', v_sub, 'kind', v_kind, 'modules', to_jsonb(v_modules),
    'invitation_id', v_invite -> 'id', 'expires_at', v_invite -> 'expires_at');
end
$$;

comment on function platform.create_client(text, text, text, text, text[], text[], text) is
  'Super-admin : crée un client (CSE ou société), ses domaines e-mail et ses modules, et invite son premier admin '
  '(invitation nominative admin, 30 jours). Tout ou rien. Journalisé (create_org, enable_module, invite_admin).';

-- -----------------------------------------------------------------------------
-- 6. Nouvelle invitation du premier admin (super-admin)
-- -----------------------------------------------------------------------------
create function platform.invite_client_admin(p_subdomain text, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org   uuid;
  v_email text;
  v_old   uuid;
begin
  perform platform_private.require_platform_admin();
  select o.id into v_org from platform.organizations o where o.subdomain = lower(btrim(coalesce(p_subdomain, '')));
  if v_org is null then
    raise exception 'Client introuvable.';
  end if;
  v_email := platform_private.check_client_admin_email(p_email, v_org);
  if exists (
    select 1 from auth.users u join platform.memberships m on m.user_id = u.id
     where lower(u.email) = v_email and m.org_id = v_org
  ) then
    -- Un membre ne devient pas admin par une invitation (join_org le garde membre).
    raise exception 'Cette adresse est déjà membre de ce client.';
  end if;
  -- Les invitations admin encore en cours de ce client sont révoquées (journalisé) :
  -- une seule à la fois.
  for v_old in
    update platform.invitations x set revoked_at = now()
     where x.org_id = v_org and x.role = 'admin' and x.used_at is null and x.revoked_at is null
    returning x.id
  loop
    perform platform_private.audit(v_org, 'revoke_invitation', jsonb_build_object('invitation_id', v_old));
  end loop;
  return platform.invite_admin(p_subdomain, v_email);
end
$$;

comment on function platform.invite_client_admin(text, text) is
  'Super-admin : nouvelle invitation admin nominative (30 jours) pour un client ; révoque celle en cours. Journalisée (invite_admin).';

-- -----------------------------------------------------------------------------
-- 7. Droits : authenticated (le contrôle super-admin est dans chaque fonction)
-- -----------------------------------------------------------------------------
revoke execute on function
  platform.list_clients(),
  platform.create_client(text, text, text, text, text[], text[], text),
  platform.invite_client_admin(text, text)
from public, anon, authenticated, service_role;
grant execute on function
  platform.list_clients(),
  platform.create_client(text, text, text, text, text[], text[], text),
  platform.invite_client_admin(text, text)
to authenticated;
