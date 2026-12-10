-- =============================================================================
-- HUB — Rubrique « Comptes rendus » — Migration 33 : bibliothèque des PV du CSE
-- -----------------------------------------------------------------------------
-- Demande de Lucas (09/12/2026) : « Comptes rendus / PV des réunions : le CSE doit de
-- toute façon les porter à la connaissance des salariés. En faire une bibliothèque
-- consultable est un vrai argument pour les élus. » Troisième partie de l'espace
-- officiel « Votre CSE » : brique activable séparément (décision de Lucas).
--
-- Module du catalogue (code « reunions », « Comptes rendus ») : rubrique officielle
-- (section « Votre CSE » de l'accueil), pas de tuile.
--
--   • reunions.minutes             un compte rendu : titre, date de la réunion, type
--                                  (ordinaire, extraordinaire, CSSCT, autre), résumé
--                                  ou ordre du jour, PDF (au moins l'un des deux)
--   Lecture : membres de leur CSE, rubrique active ; super-admin : tout.
--   • reunions.save_minutes(…)     admin de son CSE, rubrique active ; journalisé
--   • reunions.delete_minutes(id)  idem ; renvoie le PDF à retirer du stockage
--
-- PDF : bucket privé « reunions-documents » (PDF, 10 Mo), un dossier par CSE ; mêmes
-- règles que les documents des élus (migration 32), avec la rubrique « reunions ».
--
-- Isolation (CLAUDE.md) : org_id, RLS en double verrou (GRANT select seul +
-- politique), FK composite (created_by, org_id) vers un membre du MÊME CSE, écritures
-- uniquement par fonctions security definer (search_path vide). Aucun droit pour anon
-- ni service_role. Schéma « reunions » exposé par l'API : à ajouter à la main sur
-- hub-dev (Data API → Exposed schemas) juste après cette migration.
-- Aucun impact sur la future migration de Kollex.
-- Vérifié par supabase/tests/85_reunions.test.sql.
-- =============================================================================

insert into platform.modules (code, name) values ('reunions', 'Comptes rendus');

create schema reunions;
comment on schema reunions is
  'Rubrique « Comptes rendus » : PV et comptes rendus des réunions du CSE. Exposé par l''API ; GRANT explicites ; RLS sur toutes les tables.';

grant usage on schema reunions to authenticated, service_role;

alter default privileges for role postgres in schema reunions revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema reunions revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema reunions revoke execute on functions from public, anon, authenticated;

create table reunions.minutes (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references platform.organizations (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 120 and title = btrim(title)),
  meeting_date date not null,
  kind         text not null check (kind in ('ordinaire', 'extraordinaire', 'cssct', 'autre')),
  summary      text check (summary is null or (char_length(summary) between 1 and 5000 and summary = btrim(summary))),
  file_path    text check (file_path is null or file_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'),
  created_by   uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, org_id),
  check (file_path is null or split_part(file_path, '/', 1) = org_id::text),
  -- Un compte rendu a un PDF, un résumé, ou les deux.
  check (file_path is not null or summary is not null),
  foreign key (created_by, org_id) references platform.memberships (user_id, org_id) on delete set null (created_by)
);

create index minutes_org_idx on reunions.minutes (org_id, meeting_date desc);
create index minutes_created_by_idx on reunions.minutes (created_by, org_id);

comment on table reunions.minutes is
  'Comptes rendus et PV des réunions du CSE. Lus par les membres du CSE (rubrique active) ; écrits uniquement par save_minutes et delete_minutes.';

-- Créer ou modifier (p_id null = créer). p_file_path : chemin final du PDF (déjà déposé
-- dans le dossier du CSE) ou null. Renvoie l'id et l'ancien PDF (à retirer du stockage).
create function reunions.save_minutes(
  p_id uuid,
  p_title text,
  p_meeting_date date,
  p_kind text,
  p_summary text,
  p_file_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org     uuid := platform_private.current_org_id();
  v_title   text := btrim(coalesce(p_title, ''));
  v_kind    text := btrim(coalesce(p_kind, ''));
  v_summary text := nullif(btrim(replace(coalesce(p_summary, ''), E'\r\n', E'\n'), E' \t\n\r'), '');
  v_old     text;
  m         reunions.minutes;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('reunions') then
    raise exception 'La rubrique « Comptes rendus » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;

  if v_title = '' then raise exception 'Donnez un titre au compte rendu.'; end if;
  if char_length(v_title) > 120 then raise exception 'Le titre ne doit pas dépasser 120 caractères.'; end if;
  if p_meeting_date is null then raise exception 'Indiquez la date de la réunion.'; end if;
  if p_meeting_date > (now() at time zone 'Europe/Paris')::date + 366 then raise exception 'Date de réunion invalide.'; end if;
  if v_kind not in ('ordinaire', 'extraordinaire', 'cssct', 'autre') then raise exception 'Choisissez le type de réunion.'; end if;
  if char_length(v_summary) > 5000 then raise exception 'Le résumé ne doit pas dépasser 5000 caractères.'; end if;
  if p_file_path is not null and p_file_path !~ ('^' || v_org::text || '/[0-9a-f-]{36}\.pdf$') then
    raise exception 'Fichier invalide.';
  end if;
  if p_file_path is null and v_summary is null then
    raise exception 'Ajoutez le PDF du compte rendu ou un résumé.';
  end if;

  if p_id is null then
    insert into reunions.minutes (org_id, title, meeting_date, kind, summary, file_path, created_by)
    values (v_org, v_title, p_meeting_date, v_kind, v_summary, p_file_path, auth.uid())
    returning * into m;
    perform platform_private.audit(v_org, 'create_minutes', jsonb_build_object('minutes_id', m.id));
  else
    select x.file_path into v_old from reunions.minutes x where x.id = p_id and x.org_id = v_org for update;
    if not found then
      raise exception 'Compte rendu introuvable.';
    end if;
    update reunions.minutes x
       set title = v_title, meeting_date = p_meeting_date, kind = v_kind, summary = v_summary,
           file_path = p_file_path, updated_at = now()
     where x.id = p_id and x.org_id = v_org
    returning * into m;
    perform platform_private.audit(v_org, 'update_minutes', jsonb_build_object('minutes_id', m.id));
  end if;
  return jsonb_build_object('id', m.id, 'file_path', m.file_path, 'old_file_path', v_old);
end
$$;
comment on function reunions.save_minutes(uuid, text, date, text, text, text) is
  'Admin du CSE (rubrique active) : crée ou modifie un compte rendu de son CSE ; journalisé.';

create function reunions.delete_minutes(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := platform_private.current_org_id();
  m     reunions.minutes;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('reunions') then
    raise exception 'La rubrique « Comptes rendus » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;
  delete from reunions.minutes x where x.id = p_id and x.org_id = v_org returning * into m;
  if not found then
    raise exception 'Compte rendu introuvable.';
  end if;
  perform platform_private.audit(v_org, 'delete_minutes', jsonb_build_object('minutes_id', m.id, 'title', m.title));
  return jsonb_build_object('id', m.id, 'file_path', m.file_path);
end
$$;
comment on function reunions.delete_minutes(uuid) is
  'Admin du CSE (rubrique active) : supprime un compte rendu de son CSE ; journalisé.';

revoke all on all tables in schema reunions from public, anon, authenticated, service_role;
revoke execute on all functions in schema reunions from public, anon, authenticated, service_role;
grant select on reunions.minutes to authenticated;
grant execute on function
  reunions.save_minutes(uuid, text, date, text, text, text),
  reunions.delete_minutes(uuid)
to authenticated;

alter table reunions.minutes enable row level security;
create policy minutes_select on reunions.minutes for select to authenticated
  using (
    (org_id = (select platform_private.current_org_id()) and (select platform_private.module_enabled('reunions')))
    or (select platform_private.is_platform_admin())
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reunions-documents', 'reunions-documents', false, 10485760, array['application/pdf']);

create policy reunions_documents_select on storage.objects for select to authenticated
  using (
    bucket_id = 'reunions-documents'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.module_enabled('reunions'))
  );

create policy reunions_documents_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'reunions-documents'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.is_org_admin())
    and (select platform_private.module_enabled('reunions'))
  );

create policy reunions_documents_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'reunions-documents'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.is_org_admin())
    and (select platform_private.module_enabled('reunions'))
  );

create policy reunions_documents_platform_select on storage.objects for select to authenticated
  using (bucket_id = 'reunions-documents' and (select platform_private.is_platform_admin()));

create policy reunions_documents_platform_delete on storage.objects for delete to authenticated
  using (bucket_id = 'reunions-documents' and (select platform_private.is_platform_admin()));
