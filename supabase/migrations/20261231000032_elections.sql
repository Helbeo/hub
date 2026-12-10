-- =============================================================================
-- HUB — Rubrique « Vos élus » — Migration 30 : élections et candidats
-- -----------------------------------------------------------------------------
-- Demande de Lucas (09/12/2026) : dans l'espace officiel, « date des élections, liste
-- des candidats aux élections ». Deuxième partie de la rubrique « Vos élus »
-- (migration 31) : mêmes droits, même module (« elus »), même page /elus.
--
--   • elus.elections          un scrutin : titre, date du 1er tour, date du 2nd tour
--                             (facultative), modalités, lien de vote (https)
--   • elus.candidate_lists    une liste de candidats d'un scrutin : nom (syndicat ou
--                             liste), collège, profession de foi en PDF (facultative)
--   • elus.candidates         candidats d'une liste, dans l'ordre : nom, candidature
--                             (titulaire ou suppléant), poste ou service
--   Lecture : membres de leur CSE, rubrique active ; super-admin : tout.
--
--   • elus.save_election(…) / elus.delete_election(id)
--   • elus.save_candidate_list(…)   la liste et ses candidats (la liste des candidats
--                                   remplace l'ancienne) ; profession de foi
--   • elus.delete_candidate_list(id)
--   Admin de son CSE, rubrique active ; journalisées.
--
-- Professions de foi : bucket privé « elus-documents » (PDF, 10 Mo), un dossier par
-- CSE, mêmes politiques que les photos des élus (migration 31). Il servira aussi aux
-- comptes rendus et aux documents des droits (migrations suivantes).
--
-- Isolation (CLAUDE.md) : org_id sur toutes les tables, RLS en double verrou, FK
-- composites (id, org_id) : une liste appartient à un scrutin du MÊME CSE, un candidat
-- à une liste du MÊME CSE ; écritures uniquement par fonctions security definer
-- (search_path vide). Aucun droit pour anon ni service_role.
-- Pas de nouveau schéma (« elus » est déjà exposé). Aucun impact sur Kollex.
-- Vérifié par supabase/tests/84_elections.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
create table elus.elections (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references platform.organizations (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 120 and title = btrim(title)),
  first_round  date not null,
  second_round date check (second_round is null or second_round > first_round),
  description  text check (description is null or (char_length(description) between 1 and 2000 and description = btrim(description))),
  -- Lien vers la plateforme de vote ou la note d'information : https seulement.
  url          text check (url is null or (char_length(url) <= 500 and url ~ '^https://[^\s/?#]+\.[^\s]*$')),
  created_by   uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, org_id),
  foreign key (created_by, org_id) references platform.memberships (user_id, org_id) on delete set null (created_by)
);

create index elections_org_idx on elus.elections (org_id, first_round desc);
create index elections_created_by_idx on elus.elections (created_by, org_id);

comment on table elus.elections is
  'Élections du CSE (dates des tours, modalités). Lues par les membres du CSE (rubrique active) ; écrites uniquement par save_election et delete_election.';

create table elus.candidate_lists (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references platform.organizations (id) on delete cascade,
  election_id    uuid not null,
  name           text not null check (char_length(name) between 1 and 80 and name = btrim(name)),
  college        text check (college is null or (char_length(college) between 1 and 60 and college = btrim(college))),
  manifesto_path text check (manifesto_path is null or manifesto_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (id, org_id),
  check (manifesto_path is null or split_part(manifesto_path, '/', 1) = org_id::text),
  -- Scrutin de CE CSE.
  foreign key (election_id, org_id) references elus.elections (id, org_id) on delete cascade
);

create index candidate_lists_election_idx on elus.candidate_lists (election_id, org_id);
create index candidate_lists_org_idx on elus.candidate_lists (org_id);

comment on table elus.candidate_lists is
  'Listes de candidats d''une élection du CSE (syndicat ou liste, collège, profession de foi). Écrites uniquement par save_candidate_list et delete_candidate_list.';

create table elus.candidates (
  id        uuid primary key default gen_random_uuid(),
  org_id    uuid not null references platform.organizations (id) on delete cascade,
  list_id   uuid not null,
  position  integer not null check (position between 1 and 100),
  full_name text not null check (char_length(full_name) between 1 and 80 and full_name = btrim(full_name)),
  mandate   text not null check (mandate in ('titulaire', 'suppleant')),
  job_title text check (job_title is null or (char_length(job_title) between 1 and 80 and job_title = btrim(job_title))),
  unique (list_id, mandate, position),
  -- Liste de CE CSE.
  foreign key (list_id, org_id) references elus.candidate_lists (id, org_id) on delete cascade
);

create index candidates_org_idx on elus.candidates (org_id);

comment on table elus.candidates is
  'Candidats d''une liste, dans l''ordre de la liste (titulaires puis suppléants). Écrits uniquement par save_candidate_list.';

-- -----------------------------------------------------------------------------
-- 2. Écritures : admin de son CSE, rubrique active
-- -----------------------------------------------------------------------------
create function elus.save_election(
  p_id uuid,
  p_title text,
  p_first_round date,
  p_second_round date,
  p_description text,
  p_url text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org         uuid := platform_private.current_org_id();
  v_title       text := btrim(coalesce(p_title, ''));
  v_description text := nullif(btrim(replace(coalesce(p_description, ''), E'\r\n', E'\n'), E' \t\n\r'), '');
  v_url         text := nullif(btrim(coalesce(p_url, '')), '');
  e             elus.elections;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('elus') then
    raise exception 'La rubrique « Vos élus » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;

  if v_title = '' then raise exception 'Donnez un titre à l''élection.'; end if;
  if char_length(v_title) > 120 then raise exception 'Le titre ne doit pas dépasser 120 caractères.'; end if;
  if p_first_round is null then raise exception 'Indiquez la date du premier tour.'; end if;
  if p_second_round is not null and p_second_round <= p_first_round then
    raise exception 'Le second tour doit avoir lieu après le premier.';
  end if;
  if char_length(v_description) > 2000 then raise exception 'Les modalités ne doivent pas dépasser 2000 caractères.'; end if;
  if v_url is not null and (char_length(v_url) > 500 or v_url !~ '^https://[^\s/?#]+\.[^\s]*$') then
    raise exception 'Le lien doit être une adresse complète commençant par https://';
  end if;

  if p_id is null then
    insert into elus.elections (org_id, title, first_round, second_round, description, url, created_by)
    values (v_org, v_title, p_first_round, p_second_round, v_description, v_url, auth.uid())
    returning * into e;
    perform platform_private.audit(v_org, 'create_election', jsonb_build_object('election_id', e.id));
  else
    update elus.elections x
       set title = v_title, first_round = p_first_round, second_round = p_second_round,
           description = v_description, url = v_url, updated_at = now()
     where x.id = p_id and x.org_id = v_org
    returning * into e;
    if not found then
      raise exception 'Élection introuvable.';
    end if;
    perform platform_private.audit(v_org, 'update_election', jsonb_build_object('election_id', e.id));
  end if;
  return jsonb_build_object('id', e.id);
end
$$;
comment on function elus.save_election(uuid, text, date, date, text, text) is
  'Admin du CSE (rubrique active) : crée ou modifie une élection de son CSE ; journalisé.';

-- Supprimer une élection, ses listes et ses candidats. Renvoie les professions de foi
-- (chemins), que l'application retire du stockage.
create function elus.delete_election(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org   uuid := platform_private.current_org_id();
  v_files text[];
  e       elus.elections;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('elus') then
    raise exception 'La rubrique « Vos élus » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;
  select coalesce(array_agg(l.manifesto_path) filter (where l.manifesto_path is not null), '{}')
    into v_files
    from elus.candidate_lists l where l.election_id = p_id and l.org_id = v_org;
  delete from elus.elections x where x.id = p_id and x.org_id = v_org returning * into e;
  if not found then
    raise exception 'Élection introuvable.';
  end if;
  perform platform_private.audit(v_org, 'delete_election', jsonb_build_object('election_id', e.id, 'title', e.title));
  return jsonb_build_object('id', e.id, 'files', to_jsonb(v_files));
end
$$;
comment on function elus.delete_election(uuid) is
  'Admin du CSE (rubrique active) : supprime une élection de son CSE, ses listes et ses candidats ; journalisé.';

-- Créer ou modifier une liste (p_id null = créer) d'une élection de CE CSE, avec ses
-- candidats : p_candidates = [{"full_name", "mandate", "job_title"}…], dans l'ordre de la
-- liste (le rang est calculé par candidature : titulaires 1, 2…, suppléants 1, 2…) ; la
-- liste remplace l'ancienne. p_manifesto_path : chemin final de la profession de foi
-- (déjà déposée dans le dossier du CSE) ou null. Renvoie l'ancienne profession de foi.
create function elus.save_candidate_list(
  p_id uuid,
  p_election_id uuid,
  p_name text,
  p_college text,
  p_candidates jsonb,
  p_manifesto_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org     uuid := platform_private.current_org_id();
  v_name    text := btrim(coalesce(p_name, ''));
  v_college text := nullif(btrim(coalesce(p_college, '')), '');
  v_cands   jsonb := coalesce(p_candidates, '[]'::jsonb);
  v_old     text;
  c         jsonb;
  v_cname   text;
  v_mandate text;
  v_job     text;
  v_rangs   jsonb := '{"titulaire": 0, "suppleant": 0}'::jsonb;
  l         elus.candidate_lists;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('elus') then
    raise exception 'La rubrique « Vos élus » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;

  if v_name = '' then raise exception 'Indiquez le nom de la liste.'; end if;
  if char_length(v_name) > 80 then raise exception 'Le nom de la liste ne doit pas dépasser 80 caractères.'; end if;
  if char_length(v_college) > 60 then raise exception 'Le collège ne doit pas dépasser 60 caractères.'; end if;
  if jsonb_typeof(v_cands) <> 'array' then raise exception 'Liste de candidats invalide.'; end if;
  if jsonb_array_length(v_cands) > 100 then raise exception 'Une liste compte au plus 100 candidats.'; end if;
  if p_manifesto_path is not null and p_manifesto_path !~ ('^' || v_org::text || '/[0-9a-f-]{36}\.pdf$') then
    raise exception 'Profession de foi invalide.';
  end if;

  if p_id is null then
    if not exists (select 1 from elus.elections x where x.id = p_election_id and x.org_id = v_org) then
      raise exception 'Élection introuvable.';
    end if;
    insert into elus.candidate_lists (org_id, election_id, name, college, manifesto_path)
    values (v_org, p_election_id, v_name, v_college, p_manifesto_path)
    returning * into l;
    perform platform_private.audit(v_org, 'create_candidate_list', jsonb_build_object('list_id', l.id, 'election_id', l.election_id));
  else
    select x.manifesto_path into v_old from elus.candidate_lists x where x.id = p_id and x.org_id = v_org for update;
    if not found then
      raise exception 'Liste introuvable.';
    end if;
    update elus.candidate_lists x
       set name = v_name, college = v_college, manifesto_path = p_manifesto_path, updated_at = now()
     where x.id = p_id and x.org_id = v_org
    returning * into l;
    perform platform_private.audit(v_org, 'update_candidate_list', jsonb_build_object('list_id', l.id, 'election_id', l.election_id));
  end if;

  delete from elus.candidates x where x.list_id = l.id and x.org_id = v_org;
  for c in select value from jsonb_array_elements(v_cands) loop
    v_cname   := btrim(coalesce(c->>'full_name', ''));
    v_mandate := btrim(coalesce(c->>'mandate', ''));
    v_job     := nullif(btrim(coalesce(c->>'job_title', '')), '');
    if v_cname = '' then raise exception 'Chaque candidat doit avoir un nom.'; end if;
    if char_length(v_cname) > 80 then raise exception 'Le nom d''un candidat ne doit pas dépasser 80 caractères.'; end if;
    if v_mandate not in ('titulaire', 'suppleant') then raise exception 'Candidature invalide (titulaire ou suppléant).'; end if;
    if char_length(v_job) > 80 then raise exception 'Le poste d''un candidat ne doit pas dépasser 80 caractères.'; end if;
    v_rangs := jsonb_set(v_rangs, array[v_mandate], to_jsonb((v_rangs->>v_mandate)::integer + 1));
    insert into elus.candidates (org_id, list_id, position, full_name, mandate, job_title)
    values (v_org, l.id, (v_rangs->>v_mandate)::integer, v_cname, v_mandate, v_job);
  end loop;

  return jsonb_build_object('id', l.id, 'manifesto_path', l.manifesto_path, 'old_manifesto_path', v_old);
end
$$;
comment on function elus.save_candidate_list(uuid, uuid, text, text, jsonb, text) is
  'Admin du CSE (rubrique active) : crée ou modifie une liste de candidats d''une élection de son CSE, et ses candidats ; journalisé.';

create function elus.delete_candidate_list(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := platform_private.current_org_id();
  l     elus.candidate_lists;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('elus') then
    raise exception 'La rubrique « Vos élus » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;
  delete from elus.candidate_lists x where x.id = p_id and x.org_id = v_org returning * into l;
  if not found then
    raise exception 'Liste introuvable.';
  end if;
  perform platform_private.audit(v_org, 'delete_candidate_list', jsonb_build_object('list_id', l.id, 'name', l.name));
  return jsonb_build_object('id', l.id, 'election_id', l.election_id, 'manifesto_path', l.manifesto_path);
end
$$;
comment on function elus.delete_candidate_list(uuid) is
  'Admin du CSE (rubrique active) : supprime une liste de candidats de son CSE ; journalisé.';

-- -----------------------------------------------------------------------------
-- 3. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
revoke all on elus.elections, elus.candidate_lists, elus.candidates from public, anon, authenticated, service_role;
revoke execute on function
  elus.save_election(uuid, text, date, date, text, text),
  elus.delete_election(uuid),
  elus.save_candidate_list(uuid, uuid, text, text, jsonb, text),
  elus.delete_candidate_list(uuid)
from public, anon, authenticated, service_role;

grant select on elus.elections, elus.candidate_lists, elus.candidates to authenticated;
grant execute on function
  elus.save_election(uuid, text, date, date, text, text),
  elus.delete_election(uuid),
  elus.save_candidate_list(uuid, uuid, text, text, jsonb, text),
  elus.delete_candidate_list(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Politiques RLS (second verrou) : lecture seule
-- -----------------------------------------------------------------------------
alter table elus.elections enable row level security;
alter table elus.candidate_lists enable row level security;
alter table elus.candidates enable row level security;

create policy elections_select on elus.elections for select to authenticated
  using (
    (org_id = (select platform_private.current_org_id()) and (select platform_private.module_enabled('elus')))
    or (select platform_private.is_platform_admin())
  );

create policy candidate_lists_select on elus.candidate_lists for select to authenticated
  using (
    (org_id = (select platform_private.current_org_id()) and (select platform_private.module_enabled('elus')))
    or (select platform_private.is_platform_admin())
  );

create policy candidates_select on elus.candidates for select to authenticated
  using (
    (org_id = (select platform_private.current_org_id()) and (select platform_private.module_enabled('elus')))
    or (select platform_private.is_platform_admin())
  );

-- -----------------------------------------------------------------------------
-- 5. Documents : bucket privé « elus-documents » (PDF, 10 Mo), un dossier par CSE
--    Mêmes règles que elus-photos (migration 31).
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('elus-documents', 'elus-documents', false, 10485760, array['application/pdf']);

create policy elus_documents_select on storage.objects for select to authenticated
  using (
    bucket_id = 'elus-documents'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.module_enabled('elus'))
  );

create policy elus_documents_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'elus-documents'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.is_org_admin())
    and (select platform_private.module_enabled('elus'))
  );

create policy elus_documents_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'elus-documents'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.is_org_admin())
    and (select platform_private.module_enabled('elus'))
  );

create policy elus_documents_platform_select on storage.objects for select to authenticated
  using (bucket_id = 'elus-documents' and (select platform_private.is_platform_admin()));

create policy elus_documents_platform_delete on storage.objects for delete to authenticated
  using (bucket_id = 'elus-documents' and (select platform_private.is_platform_admin()));
