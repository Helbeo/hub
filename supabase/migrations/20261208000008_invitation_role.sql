-- =============================================================================
-- HUB — T6b — Migration 8 : rôle sur les invitations (premier admin d'un CSE)
-- -----------------------------------------------------------------------------
-- Ouverture d'un CSE client (docs/ouvrir-un-cse.md) : son premier admin rejoint
-- par une invitation nominative qui porte le rôle « admin ».
--   • platform.invitations.role : 'member' (défaut) ou 'admin'. « admin » seulement
--     pour une invitation nominative à usage unique (contrainte).
--   • platform.invite_admin(sous-domaine, adresse, expiration) : service_role SEUL,
--     journalisée. Les admins de CSE ne créent toujours que des invitations membre
--     (create_invitation inchangée : role par défaut).
--   • join_right : à adresse égale, l'invitation nominative admin passe en premier.
--   • join_org : donne le rôle de l'invitation (sinon « member ») ; adhésion en admin
--     journalisée (join_as_admin, identifiants seulement).
-- Écart Kollex : colonne en plus ; toute invitation reprise de Kollex sera « member ».
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Rôle d'une invitation
-- -----------------------------------------------------------------------------
alter table platform.invitations
  add column role text not null default 'member' check (role in ('member', 'admin')),
  add constraint invitations_admin_check check (role = 'member' or (email is not null and max_uses = 1));

comment on column platform.invitations.role is
  'Rôle donné à l''adhésion. admin : invitation nominative à usage unique, créée par le serveur (invite_admin).';

-- -----------------------------------------------------------------------------
-- 2. Règle d'entrée : à adresse égale, l'invitation admin d'abord
-- -----------------------------------------------------------------------------
create or replace function platform_private.join_right(p_org uuid, p_email text, p_code text, p_user uuid,
  out invitation_id uuid, out via text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removed timestamptz;
  i         platform.invitations;
begin
  if p_user is not null then
    select r.removed_at into v_removed from platform_private.org_removals r
     where r.org_id = p_org and r.user_id = p_user;
  end if;

  if p_code is not null then
    -- Verrou d'abord : deux adhésions simultanées avec le même code passent l'une après l'autre.
    select * into i from platform.invitations x
     where x.org_id = p_org and upper(x.code) = p_code
       for update;
    if not found
       or i.revoked_at is not null
       or (i.expires_at is not null and i.expires_at <= now())
       or (i.email is not null and i.email <> p_email)
       or i.used_at is not null
       -- Nouvelle requête après le verrou : voit les adhésions validées entre-temps.
       or (select count(*) from platform.invitation_uses u where u.invitation_id = i.id) >= i.max_uses then
      via := 'invalid_code';
      return;
    end if;
    -- Compte retiré : seule une invitation nominative créée après le retrait le laisse revenir.
    if v_removed is not null and not (i.email is not null and i.created_at > v_removed) then
      via := 'removed';
      return;
    end if;
    invitation_id := i.id;
    via := 'invitation';
    return;
  end if;

  select x.id into invitation_id
    from platform.invitations x
   where x.org_id = p_org and x.email = p_email
     and x.used_at is null and x.revoked_at is null
     and (x.expires_at is null or x.expires_at > now())
     and (v_removed is null or x.created_at > v_removed)
   order by (x.role = 'admin') desc, x.created_at, x.id
   limit 1
     for update;
  if invitation_id is not null then
    via := 'invitation';
  elsif v_removed is not null then
    via := 'removed';
  elsif split_part(p_email, '@', 2) <> ''
        and split_part(p_email, '@', 2) = any (coalesce((select o.email_domains from platform.organizations o where o.id = p_org), '{}')) then
    via := 'email_domain';
  else
    via := 'not_allowed';
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 3. join_org : rôle de l'invitation (le reste est inchangé depuis T5d)
-- -----------------------------------------------------------------------------
create or replace function platform.join_org(p_display_name text, p_subdomain text, p_code text default null)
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
  v_max   integer;
  v_role  text := 'member';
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

  select * into v_right from platform_private.join_right(v_org.id, v_email, v_code, v_uid);
  if v_right.via = 'invalid_code' then
    -- Pas d'erreur : elle annulerait l'enregistrement de l'essai.
    insert into platform_private.join_code_failures (user_id) values (v_uid);
    delete from platform_private.join_code_failures f where f.created_at < now() - interval '24 hours';
    return jsonb_build_object('status', 'invalid_code');
  elsif v_right.via in ('not_allowed', 'removed') then
    -- Compte retiré : même message qu'une adresse non autorisée (rien n'est révélé).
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

  -- Rôle : celui de l'invitation (admin seulement pour une invitation nominative créée
  -- par le serveur, invite_admin), sinon membre.
  if v_right.invitation_id is not null then
    select i.role into v_role from platform.invitations i where i.id = v_right.invitation_id;
  end if;

  begin
    insert into platform.memberships (user_id, org_id, role, display_name)
    values (v_uid, v_org.id, v_role, v_name);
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
    insert into platform.invitation_uses (invitation_id, org_id, user_id)
    values (v_right.invitation_id, v_org.id, v_uid);
    select i.max_uses into v_max from platform.invitations i where i.id = v_right.invitation_id;
    if v_max = 1 then
      -- Usage unique : utilisée (comme Kollex).
      update platform.invitations i set used_at = now(), used_by = v_uid where i.id = v_right.invitation_id;
    end if;
  end if;

  -- Retour d'un compte retiré (invitation nominative postérieure) : blocage levé, journalisé.
  delete from platform_private.org_removals r where r.org_id = v_org.id and r.user_id = v_uid;
  if found then
    perform platform_private.audit(v_org.id, 'unblock_member',
      jsonb_build_object('user_id', v_uid, 'invitation_id', v_right.invitation_id));
  end if;

  if v_role = 'admin' then
    perform platform_private.audit(v_org.id, 'join_as_admin',
      jsonb_build_object('user_id', v_uid, 'invitation_id', v_right.invitation_id));
  end if;

  return jsonb_build_object('status', 'joined', 'role', v_role, 'via', v_right.via);
end
$$;

-- -----------------------------------------------------------------------------
-- 4. Invitation du premier admin d'un CSE (service_role seul)
-- -----------------------------------------------------------------------------
create function platform.invite_admin(p_subdomain text, p_email text,
  p_expires_at timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org   uuid;
  v_exp   timestamptz := coalesce(p_expires_at, now() + interval '30 days');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  i       platform.invitations;
begin
  select o.id into v_org from platform.organizations o where o.subdomain = lower(btrim(coalesce(p_subdomain, '')));
  if v_org is null then
    raise exception 'CSE introuvable.';
  end if;
  if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Adresse e-mail invalide.';
  end if;
  if v_exp <= now() then
    raise exception 'La date d''expiration doit être dans le futur.';
  end if;
  if v_exp > now() + interval '1 year' then
    raise exception 'Une invitation ne peut pas durer plus d''un an.';
  end if;

  insert into platform.invitations (org_id, email, code, expires_at, max_uses, role)
  values (v_org, v_email, platform_private.new_invitation_code(), v_exp, 1, 'admin')
  returning * into i;
  -- Journal : identifiant seulement (jamais l'adresse). Acteur vide : action plateforme.
  perform platform_private.audit(v_org, 'invite_admin', jsonb_build_object('invitation_id', i.id));
  return jsonb_build_object('id', i.id, 'expires_at', i.expires_at, 'role', i.role);
end
$$;

comment on function platform.invite_admin(text, text, timestamptz) is
  'Serveur (service_role) : invitation nominative admin dans un CSE (premier admin d''un CSE client). Journalisée.';

revoke execute on function platform.invite_admin(text, text, timestamptz) from public, anon, authenticated, service_role;
grant execute on function platform.invite_admin(text, text, timestamptz) to service_role;
