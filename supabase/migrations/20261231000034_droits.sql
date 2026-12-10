-- =============================================================================
-- HUB — Rubrique « Vos droits » — Migration 34 : questions-réponses et documents
-- -----------------------------------------------------------------------------
-- Demande de Lucas (09/12/2026) : « FAQ droits salariés : mutuelle, congés, accords
-- d'entreprise, sous forme de documents ou de Q&R. Ça se prête bien à un assistant IA
-- alimenté par les documents du CSE. » Quatrième partie de l'espace officiel « Votre
-- CSE » : brique activable séparément (décision de Lucas). L'assistant IA viendra ensuite
-- et s'appuiera sur ces fiches (et sur les comptes rendus).
--
-- Module du catalogue (code « droits », « Vos droits ») : rubrique officielle (section
-- « Votre CSE » de l'accueil), pas de tuile.
--
--   • droits.entries             une fiche : thème (mutuelle, congés, temps de travail,
--                                salaire, accords, autre), question ou titre, réponse ou
--                                description, PDF (au moins la réponse ou le PDF)
--   Lecture : membres de leur CSE, rubrique active ; super-admin : tout.
--   • droits.save_entry(…)       admin de son CSE, rubrique active ; journalisé
--   • droits.delete_entry(id)    idem ; renvoie le PDF à retirer du stockage
--
-- PDF : bucket privé « droits-documents » (PDF, 10 Mo), un dossier par CSE ; mêmes
-- règles que les comptes rendus (migration 33), avec la rubrique « droits ».
--
-- Isolation (CLAUDE.md) : org_id, RLS en double verrou (GRANT select seul +
-- politique), FK composite (created_by, org_id) vers un membre du MÊME CSE, écritures
-- uniquement par fonctions security definer (search_path vide). Aucun droit pour anon
-- ni service_role. Schéma « droits » exposé par l'API : à ajouter à la main sur
-- hub-dev (Data API → Exposed schemas) juste après cette migration.
-- Aucun impact sur la future migration de Kollex.
-- Vérifié par supabase/tests/86_droits.test.sql.
-- =============================================================================

insert into platform.modules (code, name) values ('droits', 'Vos droits');

create schema droits;
comment on schema droits is
  'Rubrique « Vos droits » : questions-réponses et documents sur les droits des salariés. Exposé par l''API ; GRANT explicites ; RLS sur toutes les tables.';

grant usage on schema droits to authenticated, service_role;

alter default privileges for role postgres in schema droits revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema droits revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema droits revoke execute on functions from public, anon, authenticated;

create table droits.entries (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references platform.organizations (id) on delete cascade,
  topic       text not null check (topic in ('mutuelle', 'conges', 'temps', 'salaire', 'accords', 'autre')),
  title       text not null check (char_length(title) between 1 and 200 and title = btrim(title)),
  body        text check (body is null or (char_length(body) between 1 and 8000 and body = btrim(body))),
  file_path   text check (file_path is null or file_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'),
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, org_id),
  check (file_path is null or split_part(file_path, '/', 1) = org_id::text),
  -- Une fiche a une réponse, un PDF, ou les deux.
  check (file_path is not null or body is not null),
  foreign key (created_by, org_id) references platform.memberships (user_id, org_id) on delete set null (created_by)
);

create index entries_org_idx on droits.entries (org_id, topic);
create index entries_created_by_idx on droits.entries (created_by, org_id);

comment on table droits.entries is
  'Fiches « Vos droits » du CSE (question-réponse ou document). Lues par les membres du CSE (rubrique active) ; écrites uniquement par save_entry et delete_entry.';

-- Créer ou modifier (p_id null = créer). p_file_path : chemin final du PDF (déjà déposé
-- dans le dossier du CSE) ou null. Renvoie l'id et l'ancien PDF (à retirer du stockage).
create function droits.save_entry(
  p_id uuid,
  p_topic text,
  p_title text,
  p_body text,
  p_file_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org   uuid := platform_private.current_org_id();
  v_topic text := btrim(coalesce(p_topic, ''));
  v_title text := btrim(coalesce(p_title, ''));
  v_body  text := nullif(btrim(replace(coalesce(p_body, ''), E'\r\n', E'\n'), E' \t\n\r'), '');
  v_old   text;
  e       droits.entries;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('droits') then
    raise exception 'La rubrique « Vos droits » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;

  if v_topic not in ('mutuelle', 'conges', 'temps', 'salaire', 'accords', 'autre') then raise exception 'Choisissez un thème.'; end if;
  if v_title = '' then raise exception 'Écrivez la question ou le titre du document.'; end if;
  if char_length(v_title) > 200 then raise exception 'La question ne doit pas dépasser 200 caractères.'; end if;
  if char_length(v_body) > 8000 then raise exception 'La réponse ne doit pas dépasser 8000 caractères.'; end if;
  if p_file_path is not null and p_file_path !~ ('^' || v_org::text || '/[0-9a-f-]{36}\.pdf$') then
    raise exception 'Fichier invalide.';
  end if;
  if p_file_path is null and v_body is null then
    raise exception 'Écrivez la réponse ou ajoutez un document PDF.';
  end if;

  if p_id is null then
    insert into droits.entries (org_id, topic, title, body, file_path, created_by)
    values (v_org, v_topic, v_title, v_body, p_file_path, auth.uid())
    returning * into e;
    perform platform_private.audit(v_org, 'create_rights_entry', jsonb_build_object('entry_id', e.id));
  else
    select x.file_path into v_old from droits.entries x where x.id = p_id and x.org_id = v_org for update;
    if not found then
      raise exception 'Fiche introuvable.';
    end if;
    update droits.entries x
       set topic = v_topic, title = v_title, body = v_body, file_path = p_file_path, updated_at = now()
     where x.id = p_id and x.org_id = v_org
    returning * into e;
    perform platform_private.audit(v_org, 'update_rights_entry', jsonb_build_object('entry_id', e.id));
  end if;
  return jsonb_build_object('id', e.id, 'file_path', e.file_path, 'old_file_path', v_old);
end
$$;
comment on function droits.save_entry(uuid, text, text, text, text) is
  'Admin du CSE (rubrique active) : crée ou modifie une fiche « Vos droits » de son CSE ; journalisé.';

create function droits.delete_entry(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := platform_private.current_org_id();
  e     droits.entries;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('droits') then
    raise exception 'La rubrique « Vos droits » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;
  delete from droits.entries x where x.id = p_id and x.org_id = v_org returning * into e;
  if not found then
    raise exception 'Fiche introuvable.';
  end if;
  perform platform_private.audit(v_org, 'delete_rights_entry', jsonb_build_object('entry_id', e.id, 'title', e.title));
  return jsonb_build_object('id', e.id, 'file_path', e.file_path);
end
$$;
comment on function droits.delete_entry(uuid) is
  'Admin du CSE (rubrique active) : supprime une fiche « Vos droits » de son CSE ; journalisé.';

revoke all on all tables in schema droits from public, anon, authenticated, service_role;
revoke execute on all functions in schema droits from public, anon, authenticated, service_role;
grant select on droits.entries to authenticated;
grant execute on function
  droits.save_entry(uuid, text, text, text, text),
  droits.delete_entry(uuid)
to authenticated;

alter table droits.entries enable row level security;
create policy entries_select on droits.entries for select to authenticated
  using (
    (org_id = (select platform_private.current_org_id()) and (select platform_private.module_enabled('droits')))
    or (select platform_private.is_platform_admin())
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('droits-documents', 'droits-documents', false, 10485760, array['application/pdf']);

create policy droits_documents_select on storage.objects for select to authenticated
  using (
    bucket_id = 'droits-documents'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.module_enabled('droits'))
  );

create policy droits_documents_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'droits-documents'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.is_org_admin())
    and (select platform_private.module_enabled('droits'))
  );

create policy droits_documents_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'droits-documents'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.is_org_admin())
    and (select platform_private.module_enabled('droits'))
  );

create policy droits_documents_platform_select on storage.objects for select to authenticated
  using (bucket_id = 'droits-documents' and (select platform_private.is_platform_admin()));

create policy droits_documents_platform_delete on storage.objects for delete to authenticated
  using (bucket_id = 'droits-documents' and (select platform_private.is_platform_admin()));
