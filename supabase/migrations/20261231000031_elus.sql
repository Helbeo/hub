-- =============================================================================
-- HUB — Rubrique « Vos élus » — Migration 31 : élus, commissions, contact du CSE
-- -----------------------------------------------------------------------------
-- Demande de Lucas (09/12/2026) : un espace officiel du CSE, distinct des jeux, où les
-- salariés retrouvent leurs élus (trombinoscope, commissions, contact direct). Première
-- des briques de l'espace « Votre CSE » (décision de Lucas : chaque partie est une
-- brique activable séparément ; élections, comptes rendus et droits viendront ensuite).
--
-- Module du catalogue (code « elus ») : rubrique du CSE comme « Mes avantages »
-- (MODULES_RUBRIQUES), activée CSE par CSE. Module non activé ou suspendu : rien n'est
-- lisible ni modifiable, même par l'admin.
--
--   • elus.representatives        un élu : nom, mandat (titulaire, suppléant,
--                                 représentant syndical), fonction (Secrétaire…),
--                                 collège, syndicat ou liste, poste ou service,
--                                 e-mail et téléphone de contact, photo (facultatifs)
--   • elus.commissions            une commission : nom, rôle (description)
--   • elus.commission_members     membres d'une commission (élus du même CSE),
--                                 dont au plus un président ou une présidente
--   • elus.contacts               contact général du CSE : e-mail, téléphone,
--                                 local, permanences (une ligne par CSE)
--   Lecture : membres de leur CSE, module actif ; super-admin : tout.
--
--   • elus.save_representative(…)   admin de son CSE, module actif : crée ou modifie
--   • elus.delete_representative(id)
--   • elus.save_commission(…)       nom, description, membres, président
--   • elus.delete_commission(id)
--   • elus.save_contact(…)          contact général (tout vide = retiré)
--   Toutes journalisées.
--
-- Photos : bucket privé « elus-photos », un dossier par CSE (même modèle que
-- event-images, migration 20) ; lecture par les membres du CSE (module actif), dépôt
-- et suppression par ses admins ; super-admin : lecture et suppression (nettoyage
-- d'un client supprimé, migration 25).
--
-- Isolation (CLAUDE.md) : org_id sur toutes les tables, RLS en double verrou (GRANT
-- select seul + politiques), FK composites (id, org_id) : un membre de commission est
-- un élu du MÊME CSE, l'auteur un membre du MÊME CSE ; écritures uniquement par les
-- fonctions security definer (search_path vide). Aucun droit pour anon ; aucun droit
-- direct pour service_role.
-- Schéma « elus » exposé par l'API : à ajouter à la main sur hub-dev (Data API →
-- Exposed schemas) juste après cette migration, voir docs/supabase-setup.md.
-- Aucun impact sur la future migration de Kollex (tables propres au HUB).
-- Vérifié par supabase/tests/83_elus.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Catalogue des modules du socle
-- -----------------------------------------------------------------------------
insert into platform.modules (code, name) values ('elus', 'Élus');

-- -----------------------------------------------------------------------------
-- 2. Schéma
-- -----------------------------------------------------------------------------
create schema elus;
comment on schema elus is
  'Rubrique « Vos élus » : élus du CSE, commissions, contact. Exposé par l''API ; GRANT explicites ; RLS sur toutes les tables.';

grant usage on schema elus to authenticated, service_role;

alter default privileges for role postgres in schema elus revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema elus revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema elus revoke execute on functions from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Tables
-- -----------------------------------------------------------------------------
create table elus.representatives (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  full_name  text not null check (char_length(full_name) between 1 and 80 and full_name = btrim(full_name)),
  mandate    text not null check (mandate in ('titulaire', 'suppleant', 'representant_syndical')),
  -- Fonction au bureau ou rôle particulier : « Secrétaire », « Référent harcèlement »…
  office     text check (office is null or (char_length(office) between 1 and 80 and office = btrim(office))),
  college    text check (college is null or (char_length(college) between 1 and 60 and college = btrim(college))),
  union_name text check (union_name is null or (char_length(union_name) between 1 and 60 and union_name = btrim(union_name))),
  -- Poste, service ou site : aide les salariés à reconnaître leur élu.
  job_title  text check (job_title is null or (char_length(job_title) between 1 and 80 and job_title = btrim(job_title))),
  email      text check (email is null or (char_length(email) <= 254 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$')),
  phone      text check (phone is null or phone ~ '^\+?[0-9][0-9 .]{5,24}$'),
  photo_path text check (photo_path is null or photo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id),
  -- La photo est rangée dans le dossier de CE CSE.
  check (photo_path is null or split_part(photo_path, '/', 1) = org_id::text),
  -- L'auteur est un membre de CE CSE ; s'il quitte le CSE, la fiche reste.
  foreign key (created_by, org_id) references platform.memberships (user_id, org_id) on delete set null (created_by)
);

create index representatives_org_idx on elus.representatives (org_id, full_name);
create index representatives_created_by_idx on elus.representatives (created_by, org_id);

comment on table elus.representatives is
  'Élus du CSE (trombinoscope). Lus par les membres du CSE (module actif) ; écrits uniquement par save_representative et delete_representative.';

create table elus.commissions (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references platform.organizations (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80 and name = btrim(name)),
  description text check (description is null or (char_length(description) between 1 and 1000 and description = btrim(description))),
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, name),
  foreign key (created_by, org_id) references platform.memberships (user_id, org_id) on delete set null (created_by)
);

create index commissions_created_by_idx on elus.commissions (created_by, org_id);

comment on table elus.commissions is
  'Commissions du CSE (restauration, loisirs, CSSCT…). Lues par les membres du CSE (module actif) ; écrites uniquement par save_commission et delete_commission.';

create table elus.commission_members (
  commission_id     uuid not null,
  representative_id uuid not null,
  org_id            uuid not null references platform.organizations (id) on delete cascade,
  is_chair          boolean not null default false,
  primary key (commission_id, representative_id),
  -- Commission et élu de CE CSE.
  foreign key (commission_id, org_id) references elus.commissions (id, org_id) on delete cascade,
  foreign key (representative_id, org_id) references elus.representatives (id, org_id) on delete cascade
);

create index commission_members_representative_idx on elus.commission_members (representative_id, org_id);
create index commission_members_org_idx on elus.commission_members (org_id);
-- Au plus un président ou une présidente par commission.
create unique index commission_members_one_chair on elus.commission_members (commission_id) where is_chair;

comment on table elus.commission_members is
  'Membres des commissions (élus du même CSE), dont au plus un président. Écrits uniquement par save_commission.';

create table elus.contacts (
  org_id       uuid primary key references platform.organizations (id) on delete cascade,
  email        text check (email is null or (char_length(email) <= 254 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$')),
  phone        text check (phone is null or phone ~ '^\+?[0-9][0-9 .]{5,24}$'),
  location     text check (location is null or (char_length(location) between 1 and 120 and location = btrim(location))),
  office_hours text check (office_hours is null or (char_length(office_hours) between 1 and 300 and office_hours = btrim(office_hours))),
  updated_by   uuid,
  updated_at   timestamptz not null default now(),
  check (coalesce(email, phone, location, office_hours) is not null),
  foreign key (updated_by, org_id) references platform.memberships (user_id, org_id) on delete set null (updated_by)
);

create index contacts_updated_by_idx on elus.contacts (updated_by, org_id);

comment on table elus.contacts is
  'Contact général du CSE (e-mail, téléphone, local, permanences). Lu par les membres du CSE (module actif) ; écrit uniquement par save_contact.';

-- -----------------------------------------------------------------------------
-- 4. Écritures : admin de son CSE, module actif
-- -----------------------------------------------------------------------------
-- Contrôles communs, répétés dans chaque fonction (même texte que les autres briques) :
--   admin du CSE de l'appelant, puis rubrique active.

-- Créer ou modifier un élu (p_id null = créer). Textes nettoyés ; valeur vide → null.
-- p_photo_path : chemin final de la photo (déjà déposée dans le dossier du CSE) ou null.
-- Renvoie l'id, la photo et l'ancienne photo (que l'application retire du stockage).
create function elus.save_representative(
  p_id uuid,
  p_full_name text,
  p_mandate text,
  p_office text,
  p_college text,
  p_union_name text,
  p_job_title text,
  p_email text,
  p_phone text,
  p_photo_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org     uuid := platform_private.current_org_id();
  v_name    text := btrim(coalesce(p_full_name, ''));
  v_mandate text := btrim(coalesce(p_mandate, ''));
  v_office  text := nullif(btrim(coalesce(p_office, '')), '');
  v_college text := nullif(btrim(coalesce(p_college, '')), '');
  v_union   text := nullif(btrim(coalesce(p_union_name, '')), '');
  v_job     text := nullif(btrim(coalesce(p_job_title, '')), '');
  v_email   text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone   text := nullif(regexp_replace(btrim(coalesce(p_phone, '')), '\s+', ' ', 'g'), '');
  v_old     text;
  r         elus.representatives;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('elus') then
    raise exception 'La rubrique « Vos élus » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;

  if v_name = '' then raise exception 'Indiquez le nom de l''élu.'; end if;
  if char_length(v_name) > 80 then raise exception 'Le nom ne doit pas dépasser 80 caractères.'; end if;
  if v_mandate not in ('titulaire', 'suppleant', 'representant_syndical') then raise exception 'Choisissez le mandat.'; end if;
  if char_length(v_office) > 80 then raise exception 'La fonction ne doit pas dépasser 80 caractères.'; end if;
  if char_length(v_college) > 60 then raise exception 'Le collège ne doit pas dépasser 60 caractères.'; end if;
  if char_length(v_union) > 60 then raise exception 'Le syndicat ou la liste ne doit pas dépasser 60 caractères.'; end if;
  if char_length(v_job) > 80 then raise exception 'Le poste ou service ne doit pas dépasser 80 caractères.'; end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$') then
    raise exception 'Adresse e-mail invalide.';
  end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9][0-9 .]{5,24}$' then
    raise exception 'Numéro de téléphone invalide.';
  end if;
  if p_photo_path is not null and p_photo_path !~ ('^' || v_org::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then
    raise exception 'Photo invalide.';
  end if;

  if p_id is null then
    insert into elus.representatives (org_id, full_name, mandate, office, college, union_name, job_title, email, phone, photo_path, created_by)
    values (v_org, v_name, v_mandate, v_office, v_college, v_union, v_job, v_email, v_phone, p_photo_path, auth.uid())
    returning * into r;
    perform platform_private.audit(v_org, 'create_representative', jsonb_build_object('representative_id', r.id));
  else
    select x.photo_path into v_old from elus.representatives x where x.id = p_id and x.org_id = v_org for update;
    if not found then
      raise exception 'Élu introuvable.';
    end if;
    update elus.representatives x
       set full_name = v_name, mandate = v_mandate, office = v_office, college = v_college, union_name = v_union,
           job_title = v_job, email = v_email, phone = v_phone, photo_path = p_photo_path, updated_at = now()
     where x.id = p_id and x.org_id = v_org
    returning * into r;
    perform platform_private.audit(v_org, 'update_representative', jsonb_build_object('representative_id', r.id));
  end if;

  return jsonb_build_object('id', r.id, 'photo_path', r.photo_path, 'old_photo_path', v_old);
end
$$;
comment on function elus.save_representative(uuid, text, text, text, text, text, text, text, text, text) is
  'Admin du CSE (rubrique active) : crée ou modifie un élu de son CSE ; journalisé.';

-- Supprimer un élu (et sa place dans les commissions). Renvoie sa photo, à retirer du stockage.
create function elus.delete_representative(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := platform_private.current_org_id();
  r     elus.representatives;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('elus') then
    raise exception 'La rubrique « Vos élus » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;
  delete from elus.representatives x where x.id = p_id and x.org_id = v_org returning * into r;
  if not found then
    raise exception 'Élu introuvable.';
  end if;
  -- Journal sans le nom de la personne (donnée personnelle) : l'identifiant suffit.
  perform platform_private.audit(v_org, 'delete_representative', jsonb_build_object('representative_id', r.id));
  return jsonb_build_object('id', r.id, 'photo_path', r.photo_path);
end
$$;
comment on function elus.delete_representative(uuid) is
  'Admin du CSE (rubrique active) : supprime un élu de son CSE (et ses places en commission) ; journalisé.';

-- Créer ou modifier une commission (p_id null = créer), avec ses membres (élus de ce
-- CSE ; la liste remplace l'ancienne) et au plus un président, choisi parmi eux.
create function elus.save_commission(
  p_id uuid,
  p_name text,
  p_description text,
  p_members uuid[],
  p_chair uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org         uuid := platform_private.current_org_id();
  v_name        text := btrim(coalesce(p_name, ''));
  v_description text := nullif(btrim(replace(coalesce(p_description, ''), E'\r\n', E'\n'), E' \t\n\r'), '');
  v_members     uuid[] := coalesce((select array_agg(distinct m) from unnest(p_members) m where m is not null), '{}');
  c             elus.commissions;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('elus') then
    raise exception 'La rubrique « Vos élus » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;

  if v_name = '' then raise exception 'Donnez un nom à la commission.'; end if;
  if char_length(v_name) > 80 then raise exception 'Le nom ne doit pas dépasser 80 caractères.'; end if;
  if char_length(v_description) > 1000 then raise exception 'La description ne doit pas dépasser 1000 caractères.'; end if;
  if cardinality(v_members) > 50 then raise exception 'Une commission compte au plus 50 membres.'; end if;
  -- Membres : élus de CE CSE seulement (même message pour un élu inconnu ou d'un autre CSE).
  if exists (
    select 1 from unnest(v_members) m
     where not exists (select 1 from elus.representatives x where x.id = m and x.org_id = v_org)
  ) then
    raise exception 'Élu introuvable.';
  end if;
  if p_chair is not null and not (p_chair = any (v_members)) then
    raise exception 'Le président doit être membre de la commission.';
  end if;
  if exists (
    select 1 from elus.commissions x
     where x.org_id = v_org and lower(x.name) = lower(v_name) and x.id is distinct from p_id
  ) then
    raise exception 'Une commission porte déjà ce nom.';
  end if;

  if p_id is null then
    insert into elus.commissions (org_id, name, description, created_by)
    values (v_org, v_name, v_description, auth.uid())
    returning * into c;
    perform platform_private.audit(v_org, 'create_commission', jsonb_build_object('commission_id', c.id));
  else
    update elus.commissions x
       set name = v_name, description = v_description, updated_at = now()
     where x.id = p_id and x.org_id = v_org
    returning * into c;
    if not found then
      raise exception 'Commission introuvable.';
    end if;
    perform platform_private.audit(v_org, 'update_commission', jsonb_build_object('commission_id', c.id));
  end if;

  delete from elus.commission_members x where x.commission_id = c.id and x.org_id = v_org;
  insert into elus.commission_members (commission_id, representative_id, org_id, is_chair)
  select c.id, m, v_org, m is not distinct from p_chair from unnest(v_members) m;

  return jsonb_build_object('id', c.id);
end
$$;
comment on function elus.save_commission(uuid, text, text, uuid[], uuid) is
  'Admin du CSE (rubrique active) : crée ou modifie une commission de son CSE, ses membres et son président ; journalisé.';

create function elus.delete_commission(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := platform_private.current_org_id();
  c     elus.commissions;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('elus') then
    raise exception 'La rubrique « Vos élus » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;
  delete from elus.commissions x where x.id = p_id and x.org_id = v_org returning * into c;
  if not found then
    raise exception 'Commission introuvable.';
  end if;
  perform platform_private.audit(v_org, 'delete_commission', jsonb_build_object('commission_id', c.id, 'name', c.name));
  return jsonb_build_object('id', c.id);
end
$$;
comment on function elus.delete_commission(uuid) is
  'Admin du CSE (rubrique active) : supprime une commission de son CSE ; journalisé.';

-- Contact général du CSE. Tous les champs vides : le bloc « Contacter le CSE » disparaît.
create function elus.save_contact(p_email text, p_phone text, p_location text, p_office_hours text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org   uuid := platform_private.current_org_id();
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone text := nullif(regexp_replace(btrim(coalesce(p_phone, '')), '\s+', ' ', 'g'), '');
  v_loc   text := nullif(btrim(coalesce(p_location, '')), '');
  v_hours text := nullif(btrim(replace(coalesce(p_office_hours, ''), E'\r\n', E'\n'), E' \t\n\r'), '');
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('elus') then
    raise exception 'La rubrique « Vos élus » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;

  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$') then
    raise exception 'Adresse e-mail invalide.';
  end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9][0-9 .]{5,24}$' then
    raise exception 'Numéro de téléphone invalide.';
  end if;
  if char_length(v_loc) > 120 then raise exception 'Le lieu ne doit pas dépasser 120 caractères.'; end if;
  if char_length(v_hours) > 300 then raise exception 'Les permanences ne doivent pas dépasser 300 caractères.'; end if;

  if coalesce(v_email, v_phone, v_loc, v_hours) is null then
    delete from elus.contacts x where x.org_id = v_org;
  else
    insert into elus.contacts (org_id, email, phone, location, office_hours, updated_by, updated_at)
    values (v_org, v_email, v_phone, v_loc, v_hours, auth.uid(), now())
    on conflict (org_id) do update
      set email = excluded.email, phone = excluded.phone, location = excluded.location,
          office_hours = excluded.office_hours, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  end if;
  perform platform_private.audit(v_org, 'update_cse_contact', '{}'::jsonb);
  return jsonb_build_object('ok', true);
end
$$;
comment on function elus.save_contact(text, text, text, text) is
  'Admin du CSE (rubrique active) : enregistre le contact général du CSE (tout vide = retiré) ; journalisé.';

-- -----------------------------------------------------------------------------
-- 5. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
revoke all on all tables in schema elus from public, anon, authenticated, service_role;
revoke execute on all functions in schema elus from public, anon, authenticated, service_role;

grant select on elus.representatives, elus.commissions, elus.commission_members, elus.contacts to authenticated;
grant execute on function
  elus.save_representative(uuid, text, text, text, text, text, text, text, text, text),
  elus.delete_representative(uuid),
  elus.save_commission(uuid, text, text, uuid[], uuid),
  elus.delete_commission(uuid),
  elus.save_contact(text, text, text, text)
to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Politiques RLS (second verrou) : lecture seule, aucune politique d'écriture
--    Membres du CSE dont la rubrique est active ; super-admin : tout (l'application
--    filtre en plus sur l'org_id du CSE résolu).
-- -----------------------------------------------------------------------------
alter table elus.representatives enable row level security;
alter table elus.commissions enable row level security;
alter table elus.commission_members enable row level security;
alter table elus.contacts enable row level security;

create policy representatives_select on elus.representatives for select to authenticated
  using (
    (org_id = (select platform_private.current_org_id()) and (select platform_private.module_enabled('elus')))
    or (select platform_private.is_platform_admin())
  );

create policy commissions_select on elus.commissions for select to authenticated
  using (
    (org_id = (select platform_private.current_org_id()) and (select platform_private.module_enabled('elus')))
    or (select platform_private.is_platform_admin())
  );

create policy commission_members_select on elus.commission_members for select to authenticated
  using (
    (org_id = (select platform_private.current_org_id()) and (select platform_private.module_enabled('elus')))
    or (select platform_private.is_platform_admin())
  );

create policy contacts_select on elus.contacts for select to authenticated
  using (
    (org_id = (select platform_private.current_org_id()) and (select platform_private.module_enabled('elus')))
    or (select platform_private.is_platform_admin())
  );

-- -----------------------------------------------------------------------------
-- 7. Photos : bucket privé « elus-photos », un dossier par CSE
--    Lecture (URL signées) : membres du CSE, rubrique active. Dépôt et suppression :
--    admins du CSE, rubrique active. Aucune modification (une photo remplacée porte un
--    nouveau nom). JPEG, PNG ou WebP, 3 Mo au plus (réduite dans le navigateur).
--    Super-admin : lecture et suppression seulement (nettoyage d'un client supprimé).
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('elus-photos', 'elus-photos', false, 3145728, array['image/jpeg', 'image/png', 'image/webp']);

create policy elus_photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'elus-photos'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.module_enabled('elus'))
  );

create policy elus_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'elus-photos'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.is_org_admin())
    and (select platform_private.module_enabled('elus'))
  );

create policy elus_photos_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'elus-photos'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.is_org_admin())
    and (select platform_private.module_enabled('elus'))
  );

create policy elus_photos_platform_select on storage.objects for select to authenticated
  using (bucket_id = 'elus-photos' and (select platform_private.is_platform_admin()));

create policy elus_photos_platform_delete on storage.objects for delete to authenticated
  using (bucket_id = 'elus-photos' and (select platform_private.is_platform_admin()));
