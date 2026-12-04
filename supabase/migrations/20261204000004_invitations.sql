-- =============================================================================
-- HUB — T5a — Migration 4 : invitations, adhésion à un CSE, journal
-- -----------------------------------------------------------------------------
-- Repris de Kollex (migrations 20, 25, 32 et 33), adapté au schéma `platform`.
-- Plan et écarts avec Kollex : docs/phases/plan-t5a.md.
--
-- On rejoint un CSE (adresse e-mail vérifiée dans tous les cas) par :
--   1. un code d'invitation à usage unique (éventuellement réservé à une adresse) ;
--   2. une invitation nominative à son adresse (sans code) ;
--   3. le domaine de son adresse, présent dans organizations.email_domains.
--
-- Contenu :
--   • platform.audit_log            journal des actions (lecture : admins de leur CSE)
--   • platform.invitations          lecture : admins de leur CSE ; aucune écriture directe
--   • platform.join_org             RPC (authenticated) : rejoindre un CSE
--   • platform.create_invitation    RPC (authenticated, admin) : créer une invitation
--   • platform.revoke_invitation    RPC (authenticated, admin) : révoquer une invitation
--   • platform_private.can_join     service_role : « cette adresse peut-elle entrer ? »
--   • platform_private.record_join_attempt  service_role : essais avant connexion (T5b)
--   • internes (aucun rôle de l'API) : join_right (la règle, écrite une seule fois),
--     new_invitation_code, audit, tables join_code_failures et join_attempts.
--
-- Advisors : join_org, create_invitation, revoke_invitation sont des RPC voulues
-- dans platform (exceptions 0029 listées nommément dans plan-t5a.md, contrôlées
-- par supabase/tests/20_org_public.test.sql).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Journal (audit_log de Kollex)
--    Minimisation (RGPD) : details ne contient jamais d'adresse e-mail ni de code ;
--    pour une invitation, seulement son identifiant.
-- -----------------------------------------------------------------------------
create table platform.audit_log (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid references platform.organizations (id) on delete cascade, -- null = action plateforme
  actor_id   uuid references auth.users (id) on delete set null,
  action     text not null,
  details    jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index audit_log_org_created_idx on platform.audit_log (org_id, created_at desc);
create index audit_log_actor_idx on platform.audit_log (actor_id);

comment on table platform.audit_log is
  'Journal des actions. Écrit uniquement par les fonctions security definer ; lu par les admins de leur CSE. '
  'Jamais d''adresse e-mail ni de code d''invitation dans details. Compatible avec audit_log de Kollex.';

-- Écriture du journal (interne : appelée par les fonctions security definer).
create function platform_private.audit(p_org uuid, p_action text, p_details jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into platform.audit_log (org_id, actor_id, action, details)
  values (p_org, auth.uid(), p_action, coalesce(p_details, '{}'::jsonb))
$$;

-- -----------------------------------------------------------------------------
-- 2. Invitations (invitations de Kollex)
-- -----------------------------------------------------------------------------
create table platform.invitations (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  email      text check (email = lower(email)),
  code       text unique,
  expires_at timestamptz,
  used_at    timestamptz,
  used_by    uuid,
  revoked_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (email is not null or code is not null),
  -- Une invitation ne désigne que des membres de SON CSE.
  foreign key (used_by, org_id)    references platform.memberships (user_id, org_id) on delete set null (used_by),
  foreign key (created_by, org_id) references platform.memberships (user_id, org_id) on delete set null (created_by)
);

create index invitations_org_id_idx on platform.invitations (org_id);
create index invitations_email_idx on platform.invitations (email) where used_at is null;
-- Index des clés étrangères composites (advisor « unindexed_foreign_keys »).
create index invitations_used_by_idx on platform.invitations (used_by, org_id);
create index invitations_created_by_idx on platform.invitations (created_by, org_id);

comment on table platform.invitations is
  'Invitations à rejoindre un CSE (code et/ou adresse). Lues par les admins du CSE ; '
  'écrites uniquement par create_invitation, revoke_invitation et join_org. Compatible avec invitations de Kollex (sans display_name).';

-- Code d'invitation (Kollex migration 33) : 8 caractères sans ambiguïté (ni 0/O,
-- ni 1/I/L), « XXXX-XXXX », tirage cryptographique sans biais, unique.
create function platform_private.new_invitation_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_alpha constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code  text;
begin
  loop
    v_bytes := extensions.gen_random_bytes(8);
    v_code := '';
    for i in 0..7 loop
      -- 248 = 8 × 31 : on écarte les octets 248 à 255 pour une répartition uniforme.
      while get_byte(v_bytes, i) >= 248 loop
        v_bytes := set_byte(v_bytes, i, get_byte(extensions.gen_random_bytes(1), 0));
      end loop;
      v_code := v_code || substr(v_alpha, 1 + (get_byte(v_bytes, i) % length(v_alpha)), 1);
    end loop;
    v_code := substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4);
    exit when not exists (select 1 from platform.invitations i where upper(i.code) = v_code);
  end loop;
  return v_code;
end
$$;

-- -----------------------------------------------------------------------------
-- 3. Tables internes de limitation des essais (platform_private, jamais exposé)
-- -----------------------------------------------------------------------------
-- Codes erronés saisis par un compte (Kollex S-05) : 10 par heure glissante.
create table platform_private.join_code_failures (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index join_code_failures_user_idx on platform_private.join_code_failures (user_id, created_at);
create index join_code_failures_created_idx on platform_private.join_code_failures (created_at);

-- Essais avant connexion (formulaire, T5b) : empreinte de l'IP, jamais l'IP.
-- L'empreinte est calculée par le serveur (HMAC-SHA-256 avec une clé secrète, T5b) :
-- le format (64 caractères hexadécimaux) refuse une adresse IP en clair.
create table platform_private.join_attempts (
  id         bigint generated always as identity primary key,
  ip_hash    text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  subdomain  text not null check (subdomain ~ '^[a-z0-9-]{3,40}$'),
  created_at timestamptz not null default now()
);
create index join_attempts_lookup_idx on platform_private.join_attempts (ip_hash, subdomain, created_at);
create index join_attempts_created_idx on platform_private.join_attempts (created_at);

comment on table platform_private.join_code_failures is
  'Codes d''invitation erronés, par compte (10 par heure glissante). Lignes de plus de 24 h purgées.';
comment on table platform_private.join_attempts is
  'Essais avant connexion, par empreinte d''IP et sous-domaine. Lignes de plus de 24 h purgées. Seuil : T5b.';

-- -----------------------------------------------------------------------------
-- 4. La règle d'entrée, écrite une seule fois (join_org et can_join l'appellent :
--    elles sont donc d'accord par construction). Interne : aucun rôle de l'API.
--    p_email : en minuscules ; p_code : normalisé (majuscules, sans espaces) ou null.
--    via : 'invitation' | 'email_domain' | 'invalid_code' | 'not_allowed'.
--    L'invitation trouvée est verrouillée (for update) jusqu'à la fin de la transaction.
-- -----------------------------------------------------------------------------
create function platform_private.join_right(p_org uuid, p_email text, p_code text,
  out invitation_id uuid, out via text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_code is not null then
    select i.id into invitation_id
      from platform.invitations i
     where i.org_id = p_org and upper(i.code) = p_code
       and i.used_at is null and i.revoked_at is null
       and (i.expires_at is null or i.expires_at > now())
       and (i.email is null or i.email = p_email)
       for update;
    via := case when invitation_id is null then 'invalid_code' else 'invitation' end;
    return;
  end if;

  select i.id into invitation_id
    from platform.invitations i
   where i.org_id = p_org and i.email = p_email
     and i.used_at is null and i.revoked_at is null
     and (i.expires_at is null or i.expires_at > now())
   order by i.created_at, i.id
   limit 1
     for update;
  if invitation_id is not null then
    via := 'invitation';
  elsif split_part(p_email, '@', 2) <> ''
        and split_part(p_email, '@', 2) = any (coalesce((select o.email_domains from platform.organizations o where o.id = p_org), '{}')) then
    via := 'email_domain';
  else
    via := 'not_allowed';
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 5. join_org : rejoindre le CSE du sous-domaine (après connexion)
-- -----------------------------------------------------------------------------
create function platform.join_org(p_display_name text, p_subdomain text, p_code text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_org   platform.organizations;
  v_mem   platform.memberships;
  v_email text;
  v_ok    timestamptz;
  v_code  text := nullif(upper(btrim(coalesce(p_code, ''))), '');
  v_right record;
  v_name  text := btrim(coalesce(p_display_name, ''));
begin
  if v_uid is null then
    raise exception 'Connectez-vous d''abord.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_org from platform.organizations o where o.subdomain = lower(btrim(p_subdomain));
  if not found then
    raise exception 'CSE introuvable.';
  end if;

  -- Déjà membre ? (idempotent pour ce CSE ; un compte = un CSE)
  select * into v_mem from platform.memberships m where m.user_id = v_uid;
  if found then
    if v_mem.org_id = v_org.id then
      return jsonb_build_object('status', 'member', 'role', v_mem.role);
    end if;
    raise exception 'Ce compte appartient déjà à un autre CSE.' using errcode = 'insufficient_privilege';
  end if;

  -- Adresse vérifiée obligatoire pour rejoindre.
  select lower(u.email), u.email_confirmed_at into v_email, v_ok from auth.users u where u.id = v_uid;
  if v_email is null or v_ok is null then
    raise exception 'Votre adresse e-mail n''est pas vérifiée.' using errcode = 'insufficient_privilege';
  end if;

  -- Au plus 10 codes erronés par heure glissante et par compte.
  if v_code is not null and (select count(*) from platform_private.join_code_failures f
                              where f.user_id = v_uid and f.created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Trop de codes erronés. Réessayez dans une heure.';
  end if;

  select * into v_right from platform_private.join_right(v_org.id, v_email, v_code);
  if v_right.via = 'invalid_code' then
    -- Pas d'erreur : elle annulerait l'enregistrement de l'essai.
    insert into platform_private.join_code_failures (user_id) values (v_uid);
    delete from platform_private.join_code_failures f where f.created_at < now() - interval '24 hours';
    return jsonb_build_object('status', 'invalid_code');
  elsif v_right.via = 'not_allowed' then
    raise exception 'Votre adresse ne permet pas de rejoindre ce CSE. Demandez un code d''invitation à votre CSE.';
  end if;

  -- Nom affiché : celui saisi, sinon la partie locale de l'adresse (« marie.dupont » → « Marie Dupont »).
  if v_name = '' then
    v_name := btrim(regexp_replace(
      left(initcap(replace(replace(split_part(v_email, '@', 1), '.', ' '), '_', ' ')), 60),
      '[[:cntrl:]]', '', 'g'));
    if v_name = '' then
      v_name := 'Membre';
    end if;
  end if;

  begin
    insert into platform.memberships (user_id, org_id, role, display_name)
    values (v_uid, v_org.id, 'member', v_name);
  exception
    when check_violation then
      raise exception 'Nom affiché invalide : 1 à 60 caractères, sans retour à la ligne ni caractère de contrôle.'
        using errcode = 'check_violation';
    when unique_violation then
      -- Deux appels simultanés du même compte : le premier a créé l'adhésion.
      select * into v_mem from platform.memberships m where m.user_id = v_uid;
      if v_mem.org_id = v_org.id then
        return jsonb_build_object('status', 'member', 'role', v_mem.role);
      end if;
      raise exception 'Ce compte appartient déjà à un autre CSE.' using errcode = 'insufficient_privilege';
  end;

  if v_right.invitation_id is not null then
    update platform.invitations i set used_at = now(), used_by = v_uid where i.id = v_right.invitation_id;
  end if;

  return jsonb_build_object('status', 'joined', 'role', 'member', 'via', v_right.via);
end
$$;

comment on function platform.join_org(text, text, text) is
  'Rejoindre le CSE du sous-domaine : code d''invitation, invitation nominative ou domaine autorisé ; adresse vérifiée obligatoire.';

-- -----------------------------------------------------------------------------
-- 6. Création et révocation par l'admin du CSE (Kollex migration 25)
-- -----------------------------------------------------------------------------
create function platform.create_invitation(p_email text default null, p_expires_at timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org   uuid := platform_private.current_org_id();
  v_exp   timestamptz := coalesce(p_expires_at, now() + interval '14 days');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  i       platform.invitations;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if v_exp <= now() then
    raise exception 'La date d''expiration doit être dans le futur.';
  end if;
  if v_exp > now() + interval '1 year' then
    raise exception 'Une invitation ne peut pas durer plus d''un an.';
  end if;
  if v_email is not null and v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Adresse e-mail invalide.';
  end if;

  insert into platform.invitations (org_id, email, code, expires_at, created_by)
  values (v_org, v_email, platform_private.new_invitation_code(), v_exp, auth.uid())
  returning * into i;
  perform platform_private.audit(v_org, 'create_invitation', jsonb_build_object('invitation_id', i.id));
  return jsonb_build_object('id', i.id, 'code', i.code, 'email', i.email, 'expires_at', i.expires_at);
end
$$;

create function platform.revoke_invitation(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := platform_private.current_org_id();
  i     platform.invitations;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  select * into i from platform.invitations x where x.id = p_id and x.org_id = v_org for update;
  if not found then
    raise exception 'Invitation introuvable.';
  end if;
  if i.used_at is not null then
    raise exception 'Cette invitation a déjà été utilisée : elle ne peut plus être révoquée.';
  end if;
  if i.revoked_at is null then
    update platform.invitations x set revoked_at = now() where x.id = i.id returning * into i;
    perform platform_private.audit(v_org, 'revoke_invitation', jsonb_build_object('invitation_id', i.id));
  end if;
  return jsonb_build_object('id', i.id, 'revoked_at', i.revoked_at);
end
$$;

comment on function platform.create_invitation(text, timestamptz) is
  'Admin du CSE : crée une invitation (code généré, adresse facultative, 14 jours par défaut, 1 an au plus).';
comment on function platform.revoke_invitation(uuid) is
  'Admin du CSE : révoque une invitation non utilisée de son CSE.';

-- -----------------------------------------------------------------------------
-- 7. Fonctions du serveur (service_role uniquement)
-- -----------------------------------------------------------------------------
-- can_join : vrai exactement quand join_org accepterait (joined ou member) un compte
-- VÉRIFIÉ ayant cette adresse. Ne consomme rien, n'enregistre rien.
create function platform_private.can_join(p_subdomain text, p_email text, p_code text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org   uuid;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_mem   uuid;
  v_right record;
begin
  select o.id into v_org from platform.organizations o where o.subdomain = lower(btrim(p_subdomain));
  if v_org is null or v_email = '' then
    return false;
  end if;

  -- Compte existant : membre de ce CSE → oui ; d'un autre CSE → non.
  select m.org_id into v_mem
    from auth.users u join platform.memberships m on m.user_id = u.id
   where lower(u.email) = v_email
   limit 1;
  if v_mem is not null then
    return v_mem = v_org;
  end if;

  select * into v_right
    from platform_private.join_right(v_org, v_email, nullif(upper(btrim(coalesce(p_code, ''))), ''));
  return v_right.via in ('invitation', 'email_domain');
end
$$;

comment on function platform_private.can_join(text, text, text) is
  'Serveur (service_role) : cette adresse peut-elle rejoindre ce CSE ? Même règle que join_org (join_right). Ne consomme rien.';

-- record_join_attempt : enregistre un essai avant connexion et renvoie le nombre
-- d'essais de cette empreinte sur ce sous-domaine dans la fenêtre (1 h par défaut,
-- 24 h au plus), celui-ci compris. Purge les lignes de plus de 24 h. Seuil : T5b.
create function platform_private.record_join_attempt(p_ip_hash text, p_subdomain text,
  p_window interval default interval '1 hour')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub text := lower(btrim(coalesce(p_subdomain, '')));
  v_n   integer;
begin
  if p_window is null or p_window <= interval '0' or p_window > interval '24 hours' then
    raise exception 'Fenêtre invalide : entre 0 et 24 heures.';
  end if;
  delete from platform_private.join_attempts a where a.created_at < now() - interval '24 hours';
  insert into platform_private.join_attempts (ip_hash, subdomain) values (p_ip_hash, v_sub);
  select count(*) into v_n from platform_private.join_attempts a
   where a.ip_hash = p_ip_hash and a.subdomain = v_sub and a.created_at > now() - p_window;
  return v_n;
end
$$;

comment on function platform_private.record_join_attempt(text, text, interval) is
  'Serveur (service_role) : enregistre un essai avant connexion (empreinte d''IP) et renvoie le nombre d''essais dans la fenêtre.';

-- -----------------------------------------------------------------------------
-- 8. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
-- Tables : lecture seule pour authenticated (filtrée par RLS) ; rien d'autre, pour personne.
revoke all on platform.audit_log, platform.invitations from public, anon, authenticated, service_role;
grant select on platform.audit_log, platform.invitations to authenticated;
revoke all on platform_private.join_code_failures, platform_private.join_attempts
  from public, anon, authenticated, service_role;

-- Fonctions : fermées à tous, puis ouvertes une à une.
revoke execute on function
  platform_private.audit(uuid, text, jsonb),
  platform_private.new_invitation_code(),
  platform_private.join_right(uuid, text, text),
  platform.join_org(text, text, text),
  platform.create_invitation(text, timestamptz),
  platform.revoke_invitation(uuid),
  platform_private.can_join(text, text, text),
  platform_private.record_join_attempt(text, text, interval)
from public, anon, authenticated, service_role;

grant execute on function
  platform.join_org(text, text, text),
  platform.create_invitation(text, timestamptz),
  platform.revoke_invitation(uuid)
to authenticated;

-- service_role (premier usage) : le strict nécessaire, rien de global.
grant usage on schema platform_private to service_role;
grant execute on function
  platform_private.can_join(text, text, text),
  platform_private.record_join_attempt(text, text, interval)
to service_role;

-- -----------------------------------------------------------------------------
-- 9. Politiques RLS (second verrou)
-- -----------------------------------------------------------------------------
alter table platform.audit_log                   enable row level security;
alter table platform.invitations                 enable row level security;
alter table platform_private.join_code_failures  enable row level security;
alter table platform_private.join_attempts       enable row level security;

-- Lecture : admins de leur CSE uniquement (ni membres, ni super-admin).
create policy audit_log_select on platform.audit_log for select to authenticated
  using (org_id = (select platform_private.current_org_id()) and (select platform_private.is_org_admin()));
create policy invitations_select on platform.invitations for select to authenticated
  using (org_id = (select platform_private.current_org_id()) and (select platform_private.is_org_admin()));

-- Tables internes : personne (accès seulement par les fonctions security definer).
-- Politique explicite plutôt qu'aucune : l'intention est écrite (advisor 0008).
create policy join_code_failures_none on platform_private.join_code_failures for all to public
  using (false) with check (false);
create policy join_attempts_none on platform_private.join_attempts for all to public
  using (false) with check (false);
