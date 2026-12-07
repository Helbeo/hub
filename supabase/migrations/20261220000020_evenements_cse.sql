-- =============================================================================
-- HUB — Événements du CSE — Migration 20 : événements, inscriptions, images
-- -----------------------------------------------------------------------------
-- Demande de Lucas (07/12/2026) : section « Événements » sur l'accueil du CSE.
-- L'admin crée, modifie et supprime des événements (repas, soirée…) : titre, date
-- et heure, lieu, image mise en avant, description facultative. Il active ou non
-- les inscriptions, événement par événement ; si elles sont ouvertes, les salariés
-- s'inscrivent ou se désinscrivent depuis l'accueil et l'admin voit les inscrits.
--
--   • platform.events                  événements (lecture : membres de leur CSE ; super tout)
--   • platform.event_registrations     inscriptions (lecture : la sienne ; admin : tout son CSE)
--   • platform.save_event(…)           admin de son CSE : crée ou modifie ; journalisé
--   • platform.delete_event(uuid)      admin de son CSE : supprime (inscriptions comprises) ; journalisé
--   • platform.set_registration(uuid, boolean)
--                                      membre : s'inscrire / se désinscrire (inscriptions
--                                      ouvertes, événement pas encore commencé)
--   • bucket Storage « event-images » (privé) : images, rangées par CSE
--     (<org_id>/<uuid>.<jpg|png|webp>) ; lecture : membres du CSE ; dépôt et
--     suppression : admins du CSE.
--
-- Isolation (CLAUDE.md) : org_id sur chaque table, RLS en double verrou (GRANT
-- select seul + politiques), FK composites (id, org_id) et (user_id, org_id) vers
-- les membres du MÊME CSE, écritures uniquement par les fonctions security definer
-- (search_path vide). Aucun droit pour anon.
-- Nouvelles exceptions advisor 0029 (authenticated) : save_event, delete_event,
-- set_registration, listées dans docs/phases/plan-evenements.md et contrôlées par
-- 10_isolation et 20_org_public.
-- Aucun impact sur la future migration de Kollex (tables propres au HUB).
-- Vérifié par supabase/tests/27_evenements.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Événements
-- -----------------------------------------------------------------------------
create table platform.events (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references platform.organizations (id) on delete cascade,
  title              text not null check (char_length(title) between 1 and 120 and title = btrim(title)),
  starts_at          timestamptz not null,
  location           text not null check (char_length(location) between 1 and 200 and location = btrim(location)),
  description        text check (description is null or (char_length(description) between 1 and 2000 and description = btrim(description))),
  -- Chemin de l'image dans le bucket event-images, toujours dans le dossier du CSE.
  image_path         text check (image_path is null or image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  registrations_open boolean not null default false,
  created_by         uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, org_id),
  check (image_path is null or split_part(image_path, '/', 1) = org_id::text),
  -- L'auteur est un membre de CE CSE ; s'il quitte le CSE, l'événement reste.
  foreign key (created_by, org_id) references platform.memberships (user_id, org_id) on delete set null (created_by)
);

create index events_org_starts_idx on platform.events (org_id, starts_at);
create index events_created_by_idx on platform.events (created_by, org_id);

comment on table platform.events is
  'Événements du CSE (repas, soirée…), affichés sur l''accueil. Lus par les membres du CSE ; '
  'écrits uniquement par save_event et delete_event.';

-- -----------------------------------------------------------------------------
-- 2. Inscriptions
-- -----------------------------------------------------------------------------
create table platform.event_registrations (
  event_id   uuid not null,
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  user_id    uuid not null,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id),
  -- L'événement et le salarié sont du MÊME CSE ; membre retiré ou événement supprimé :
  -- l'inscription disparaît.
  foreign key (event_id, org_id) references platform.events (id, org_id) on delete cascade,
  foreign key (user_id, org_id) references platform.memberships (user_id, org_id) on delete cascade
);

create index event_registrations_event_idx on platform.event_registrations (event_id, org_id);
create index event_registrations_user_idx on platform.event_registrations (user_id, org_id);

comment on table platform.event_registrations is
  'Inscriptions des salariés aux événements de leur CSE. Lues par l''intéressé et par les admins du CSE ; '
  'écrites uniquement par set_registration.';

-- -----------------------------------------------------------------------------
-- 3. Créer ou modifier un événement (admin du CSE)
--    Date et heure saisies à l'heure de Paris. p_image_path : chemin final de
--    l'image (null = pas d'image). Renvoie l'événement et l'ancienne image, que
--    l'application supprime du bucket si elle a changé.
-- -----------------------------------------------------------------------------
create function platform.save_event(
  p_id uuid,
  p_title text,
  p_date date,
  p_time time,
  p_location text,
  p_description text,
  p_registrations_open boolean,
  p_image_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org         uuid := platform_private.current_org_id();
  v_title       text := btrim(coalesce(p_title, ''));
  v_location    text := btrim(coalesce(p_location, ''));
  v_description text := nullif(btrim(replace(coalesce(p_description, ''), E'\r\n', E'\n'), E' \t\n\r'), '');
  v_starts_at   timestamptz;
  v_old_image   text;
  e             platform.events;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;

  if v_title = '' then raise exception 'Donnez un titre à l''événement.'; end if;
  if char_length(v_title) > 120 then raise exception 'Le titre ne doit pas dépasser 120 caractères.'; end if;
  if v_location = '' then raise exception 'Indiquez le lieu de l''événement.'; end if;
  if char_length(v_location) > 200 then raise exception 'Le lieu ne doit pas dépasser 200 caractères.'; end if;
  if char_length(v_description) > 2000 then raise exception 'La description ne doit pas dépasser 2000 caractères.'; end if;
  if p_date is null or p_time is null then raise exception 'Indiquez la date et l''heure de l''événement.'; end if;
  if p_image_path is not null and p_image_path !~ ('^' || v_org::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then
    raise exception 'Image invalide.';
  end if;

  v_starts_at := (p_date + p_time) at time zone 'Europe/Paris';

  if p_id is null then
    if v_starts_at <= now() then
      raise exception 'La date de l''événement est déjà passée.';
    end if;
    insert into platform.events (org_id, title, starts_at, location, description, image_path, registrations_open, created_by)
    values (v_org, v_title, v_starts_at, v_location, v_description, p_image_path, coalesce(p_registrations_open, false), auth.uid())
    returning * into e;
    perform platform_private.audit(v_org, 'create_event', jsonb_build_object('event_id', e.id));
  else
    select x.image_path into v_old_image from platform.events x where x.id = p_id and x.org_id = v_org for update;
    if not found then
      raise exception 'Événement introuvable.';
    end if;
    update platform.events x
       set title = v_title, starts_at = v_starts_at, location = v_location, description = v_description,
           image_path = p_image_path, registrations_open = coalesce(p_registrations_open, false), updated_at = now()
     where x.id = p_id and x.org_id = v_org
    returning * into e;
    perform platform_private.audit(v_org, 'update_event', jsonb_build_object('event_id', e.id));
  end if;

  return jsonb_build_object('id', e.id, 'starts_at', e.starts_at, 'image_path', e.image_path, 'old_image_path', v_old_image);
end
$$;
comment on function platform.save_event(uuid, text, date, time, text, text, boolean, text) is
  'Admin du CSE : crée (p_id null) ou modifie un événement de son CSE ; date et heure de Paris ; journalisé.';

-- -----------------------------------------------------------------------------
-- 4. Supprimer un événement (admin du CSE) : inscriptions comprises.
--    Renvoie le chemin de l'image, que l'application supprime du bucket.
-- -----------------------------------------------------------------------------
create function platform.delete_event(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := platform_private.current_org_id();
  e     platform.events;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  delete from platform.events x where x.id = p_id and x.org_id = v_org returning * into e;
  if not found then
    raise exception 'Événement introuvable.';
  end if;
  perform platform_private.audit(v_org, 'delete_event', jsonb_build_object('event_id', e.id, 'title', e.title));
  return jsonb_build_object('id', e.id, 'image_path', e.image_path);
end
$$;
comment on function platform.delete_event(uuid) is
  'Admin du CSE : supprime un événement de son CSE et ses inscriptions ; journalisé.';

-- -----------------------------------------------------------------------------
-- 5. S'inscrire / se désinscrire (membre du CSE)
--    Inscription : inscriptions ouvertes et événement pas encore commencé.
--    Désinscription : tant que l'événement n'a pas commencé (même si l'admin a
--    fermé les inscriptions entre-temps).
-- -----------------------------------------------------------------------------
create function platform.set_registration(p_event_id uuid, p_registered boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := platform_private.current_org_id();
  e     platform.events;
begin
  if v_org is null or auth.uid() is null then
    raise exception 'Action réservée aux membres du CSE.' using errcode = 'insufficient_privilege';
  end if;
  select * into e from platform.events x where x.id = p_event_id and x.org_id = v_org;
  if not found then
    raise exception 'Événement introuvable.';
  end if;
  if e.starts_at <= now() then
    raise exception 'L''événement a déjà commencé.';
  end if;

  if coalesce(p_registered, false) then
    if not e.registrations_open then
      raise exception 'Les inscriptions à cet événement sont fermées.';
    end if;
    insert into platform.event_registrations (event_id, org_id, user_id)
    values (e.id, v_org, auth.uid())
    on conflict (event_id, user_id) do nothing;
    return jsonb_build_object('registered', true);
  end if;

  delete from platform.event_registrations r
   where r.event_id = e.id and r.org_id = v_org and r.user_id = auth.uid();
  return jsonb_build_object('registered', false);
end
$$;
comment on function platform.set_registration(uuid, boolean) is
  'Membre du CSE : s''inscrit (inscriptions ouvertes) ou se désinscrit d''un événement de son CSE pas encore commencé.';

-- -----------------------------------------------------------------------------
-- 6. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
revoke all on platform.events, platform.event_registrations from public, anon, authenticated, service_role;
grant select on platform.events, platform.event_registrations to authenticated;

revoke execute on function platform.save_event(uuid, text, date, time, text, text, boolean, text) from public, anon, authenticated, service_role;
revoke execute on function platform.delete_event(uuid) from public, anon, authenticated, service_role;
revoke execute on function platform.set_registration(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function platform.save_event(uuid, text, date, time, text, text, boolean, text) to authenticated;
grant execute on function platform.delete_event(uuid) to authenticated;
grant execute on function platform.set_registration(uuid, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Politiques RLS (second verrou) : lecture seule, aucune politique d'écriture
-- -----------------------------------------------------------------------------
alter table platform.events enable row level security;
alter table platform.event_registrations enable row level security;

-- Membres du CSE ; super tout (l'application filtre en plus sur l'org_id du CSE résolu).
create policy events_select on platform.events for select to authenticated
  using (org_id = (select platform_private.current_org_id()) or (select platform_private.is_platform_admin()));

-- Sa propre inscription ; les admins du CSE voient tous les inscrits de leur CSE.
-- Pas de super-admin : liste nominative, propre au CSE.
create policy event_registrations_select on platform.event_registrations for select to authenticated
  using (
    org_id = (select platform_private.current_org_id())
    and (user_id = (select auth.uid()) or (select platform_private.is_org_admin()))
  );

-- -----------------------------------------------------------------------------
-- 8. Images : bucket privé « event-images », un dossier par CSE
--    Lecture (URL signées) : membres du CSE. Dépôt et suppression : admins du CSE.
--    Aucune modification (un fichier remplacé porte un nouveau nom).
--    JPEG, PNG ou WebP, 3 Mo au plus.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-images', 'event-images', false, 3145728, array['image/jpeg', 'image/png', 'image/webp']);

create policy event_images_select on storage.objects for select to authenticated
  using (
    bucket_id = 'event-images'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
  );

create policy event_images_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'event-images'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.is_org_admin())
  );

create policy event_images_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'event-images'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.is_org_admin())
  );
