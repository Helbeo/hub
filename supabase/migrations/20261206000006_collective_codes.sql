-- T5d : codes d'invitation à usages multiples (affiche QR), utilisations, retrait d'un
-- membre avec blocage du retour.
--
--  1. platform.invitations.max_uses (1 par défaut : un code Kollex = max_uses 1) ;
--     un code collectif (max_uses > 1) n'est jamais nominatif et expire toujours.
--  2. platform.invitation_uses : une ligne par adhésion faite avec une invitation.
--     Un membre retiré garde sa ligne (user_id vidé, « ancien membre ») : la place reste prise.
--  3. platform_private.org_removals : comptes retirés d'un CSE ; ils ne reviennent ni par
--     le domaine ni par un code, sauf invitation nominative à leur adresse créée APRÈS le
--     retrait (décision délibérée de l'admin). Le blocage est lié au COMPTE : un intrus
--     peut revenir avec une autre adresse ; la vraie parade est la révocation du code.
--  4. join_right / join_org / can_join : nouvelle règle (places, blocage) ; verrou de la
--     ligne de l'invitation, puis comptage des utilisations par une NOUVELLE requête
--     (elle voit les adhésions validées entre-temps) : la dernière place ne sert qu'une fois.
--  5. create_invitation(p_email, p_expires_at, p_max_uses) ; revoke_invitation accepte
--     un code collectif déjà utilisé en partie.
--  6. platform.remove_member(p_user_id) : admin de son CSE ; ni soi-même, ni le dernier admin.
-- Écarts avec Kollex : docs/phases/plan-t5d.md.

-- -----------------------------------------------------------------------------
-- 1. Nombre d'utilisations d'une invitation
-- -----------------------------------------------------------------------------
alter table platform.invitations
  add column max_uses integer not null default 1,
  add constraint invitations_max_uses_check check (max_uses between 1 and 2000),
  -- Code collectif : jamais nominatif, toujours une date d'expiration.
  add constraint invitations_collective_check check (max_uses = 1 or (email is null and expires_at is not null)),
  -- Cible des clés étrangères composites (invitation_uses).
  add constraint invitations_id_org_id_key unique (id, org_id);

comment on column platform.invitations.max_uses is
  'Nombre maximal d''adhésions avec ce code (1 = usage unique, comme Kollex ; jusqu''à 2000 pour un code collectif affiché).';

-- -----------------------------------------------------------------------------
-- 2. Utilisations
-- -----------------------------------------------------------------------------
create table platform.invitation_uses (
  id            bigint generated always as identity primary key,
  invitation_id uuid not null,
  org_id        uuid not null references platform.organizations (id) on delete cascade,
  user_id       uuid,
  used_at       timestamptz not null default now(),
  foreign key (invitation_id, org_id) references platform.invitations (id, org_id) on delete cascade,
  -- Membre retiré : la ligne reste (la place reste prise), sans le compte.
  foreign key (user_id, org_id) references platform.memberships (user_id, org_id) on delete set null (user_id)
);
create index invitation_uses_invitation_idx on platform.invitation_uses (invitation_id, org_id);
create index invitation_uses_user_idx on platform.invitation_uses (user_id, org_id);
create index invitation_uses_org_idx on platform.invitation_uses (org_id);

comment on table platform.invitation_uses is
  'Une ligne par adhésion faite avec une invitation. Lue par les admins du CSE ; écrite uniquement par join_org.';

-- Adhésions déjà faites (codes à usage unique) : une ligne chacune.
insert into platform.invitation_uses (invitation_id, org_id, user_id, used_at)
select i.id, i.org_id, i.used_by, i.used_at from platform.invitations i where i.used_at is not null;

-- -----------------------------------------------------------------------------
-- 3. Comptes retirés (table interne)
-- -----------------------------------------------------------------------------
create table platform_private.org_removals (
  id         bigint generated always as identity primary key,
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  removed_by uuid references auth.users (id) on delete set null,
  removed_at timestamptz not null default now(),
  unique (org_id, user_id)
);
create index org_removals_user_idx on platform_private.org_removals (user_id);
create index org_removals_removed_by_idx on platform_private.org_removals (removed_by);

comment on table platform_private.org_removals is
  'Comptes retirés d''un CSE par un admin : retour bloqué (domaine, code) sauf invitation nominative créée après le retrait.';

-- -----------------------------------------------------------------------------
-- 4. Règle d'entrée (remplace celle de T5a : nouveau paramètre p_user)
-- -----------------------------------------------------------------------------
drop function platform_private.join_right(uuid, text, text);

-- via : invitation, email_domain, invalid_code, not_allowed, ou removed (compte retiré
-- de ce CSE, sans invitation nominative postérieure au retrait).
create function platform_private.join_right(p_org uuid, p_email text, p_code text, p_user uuid,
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
   order by x.created_at, x.id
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
comment on function platform_private.join_right(uuid, text, text, uuid) is
  'Interne : règle d''entrée unique de join_org et can_join (code et places, invitation nominative, domaine, compte retiré).';

-- -----------------------------------------------------------------------------
-- 5. join_org : places, blocage, utilisations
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

  return jsonb_build_object('status', 'joined', 'role', 'member', 'via', v_right.via);
end
$$;

-- -----------------------------------------------------------------------------
-- 6. can_join : même règle (compte retiré compris)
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
-- 7. Création (nouveau paramètre p_max_uses) et révocation
-- -----------------------------------------------------------------------------
drop function platform.create_invitation(text, timestamptz);

create function platform.create_invitation(p_email text default null, p_expires_at timestamptz default null,
  p_max_uses integer default 1)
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
  if p_max_uses is null or p_max_uses < 1 or p_max_uses > 2000 then
    raise exception 'Nombre d''utilisations invalide : entre 1 et 2000.';
  end if;
  if p_max_uses > 1 and v_email is not null then
    raise exception 'Un code collectif ne peut pas être nominatif.';
  end if;
  if p_max_uses > 1 and p_expires_at is null then
    raise exception 'Un code collectif doit avoir une date d''expiration.';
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

  insert into platform.invitations (org_id, email, code, expires_at, created_by, max_uses)
  values (v_org, v_email, platform_private.new_invitation_code(), v_exp, auth.uid(), p_max_uses)
  returning * into i;
  perform platform_private.audit(v_org, 'create_invitation', jsonb_build_object('invitation_id', i.id));
  return jsonb_build_object('id', i.id, 'code', i.code, 'email', i.email, 'expires_at', i.expires_at, 'max_uses', i.max_uses);
end
$$;
comment on function platform.create_invitation(text, timestamptz, integer) is
  'Admin du CSE : crée une invitation dans son CSE (code à usage unique par défaut, ou code collectif jusqu''à 2000 utilisations).';

-- Un code collectif déjà utilisé en partie reste révocable (affiche à retirer) ;
-- seul un code à usage unique déjà utilisé ne l'est plus (used_at, inchangé).
create or replace function platform.revoke_invitation(p_id uuid)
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
comment on function platform.revoke_invitation(uuid) is
  'Admin du CSE : révoque une invitation de son CSE (code collectif compris, même déjà utilisé en partie).';

-- -----------------------------------------------------------------------------
-- 8. Retrait d'un membre
-- -----------------------------------------------------------------------------
create function platform.remove_member(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := platform_private.current_org_id();
  m     platform.memberships;
begin
  if v_org is null then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  -- Verrou des admins du CSE AVANT les contrôles : deux admins qui se retirent l'un
  -- l'autre au même instant passent l'un après l'autre ; le second n'est plus admin.
  perform 1 from platform.memberships x where x.org_id = v_org and x.role = 'admin' for update;
  if not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Vous ne pouvez pas vous retirer vous-même du CSE.';
  end if;
  select * into m from platform.memberships x where x.user_id = p_user_id and x.org_id = v_org for update;
  if not found then
    -- Inconnu ou d'un autre CSE : même message (rien n'est révélé).
    raise exception 'Membre introuvable.';
  end if;
  if m.role = 'admin' and not exists (
       select 1 from platform.memberships x where x.org_id = v_org and x.role = 'admin' and x.user_id <> m.user_id) then
    raise exception 'Impossible de retirer le dernier admin du CSE.';
  end if;

  -- Adhésion supprimée ; le compte de connexion reste (il devient « sans CSE »).
  -- Ses utilisations d'invitations restent comptées (user_id vidé : « ancien membre »).
  delete from platform.memberships x where x.user_id = m.user_id and x.org_id = v_org;
  perform platform_private.audit(v_org, 'remove_member', jsonb_build_object('user_id', m.user_id));

  -- Retour bloqué (domaine, codes), sauf invitation nominative créée après le retrait.
  insert into platform_private.org_removals (org_id, user_id, removed_by)
  values (v_org, m.user_id, auth.uid())
  on conflict (org_id, user_id) do update set removed_at = now(), removed_by = excluded.removed_by;
  perform platform_private.audit(v_org, 'block_member', jsonb_build_object('user_id', m.user_id));

  return jsonb_build_object('user_id', m.user_id, 'removed', true);
end
$$;
comment on function platform.remove_member(uuid) is
  'Admin du CSE : retire un membre de son CSE (ni soi-même, ni le dernier admin) ; le compte reste, son retour est bloqué.';

-- -----------------------------------------------------------------------------
-- 9. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
revoke all on platform.invitation_uses from public, anon, authenticated, service_role;
grant select on platform.invitation_uses to authenticated;
revoke all on platform_private.org_removals from public, anon, authenticated, service_role;

revoke execute on function
  platform_private.join_right(uuid, text, text, uuid),
  platform.create_invitation(text, timestamptz, integer),
  platform.remove_member(uuid)
from public, anon, authenticated, service_role;

grant execute on function
  platform.create_invitation(text, timestamptz, integer),
  platform.remove_member(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- 10. Politiques RLS (second verrou)
-- -----------------------------------------------------------------------------
alter table platform.invitation_uses       enable row level security;
alter table platform_private.org_removals  enable row level security;

create policy invitation_uses_select on platform.invitation_uses for select to authenticated
  using (org_id = (select platform_private.current_org_id()) and (select platform_private.is_org_admin()));
create policy org_removals_none on platform_private.org_removals for all to public
  using (false) with check (false);
