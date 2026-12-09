-- =============================================================================
-- HUB — Boîte à idées — Migration 27 : module IDEES (idées des salariés, votes positifs)
-- -----------------------------------------------------------------------------
-- Demande de Lucas (09/12/2026) : « une brique Boîte à idées avec un système de votes
-- positifs ». Module natif du HUB, activable par CSE comme PRONOS et JARGO (catalogue
-- platform.modules, org_modules). Aucune authentification, aucun CSE, aucun rôle propres :
-- tout vient du socle (memberships, is_org_admin, module_enabled).
--
-- Règles (plan : docs/phases/plan-idees.md) :
--   • un membre propose une idée : titre (3 à 120 caractères), description facultative
--     (1 000 caractères) ; au plus 5 idées par membre sur 24 h (anti-envoi en rafale) ;
--   • le nom de l'auteur est visible de tous les membres du CSE (choix de Lucas, 09/12) ;
--   • votes positifs seulement : un « Je soutiens » par membre et par idée, qu'il peut
--     retirer ; pas de vote sur sa propre idée ; pas de nouveau vote sur une idée
--     « réalisée » ou « non retenue » (les votes déjà donnés restent comptés) ;
--   • les admins du CSE donnent un statut (nouvelle, à l'étude, retenue, réalisée,
--     non retenue) et une réponse facultative (500 caractères) ; journalisé ;
--   • l'auteur retire son idée tant qu'elle est « nouvelle » ; un admin retire
--     n'importe quelle idée de son CSE (modération, journalisée) ;
--   • départ d'un membre : ses idées restent (sans auteur), ses votes disparaissent.
--
-- Deux schémas :
--   • idees (exposé par l'API) : tables ideas et votes, et les fonctions appelées par
--     l'écran. AUCUN droit direct sur les tables : lectures et écritures passent par les
--     fonctions security definer (search_path vide), qui filtrent sur le CSE de
--     l'appelant et sur le module actif. Les votes (qui a soutenu quoi) ne sortent jamais :
--     seuls le total et « mon vote » sont renvoyés.
--   • idees_private (jamais exposé) : fonction interne (fiche d'une idée).
--
-- Double verrou : 1. droits SQL : anon et service_role n'ont rien ; authenticated n'a que
-- EXECUTE sur les 5 fonctions de idees ; 2. RLS activée sur les deux tables sans aucune
-- politique (illisibles même si un droit était donné par erreur) ; et chaque fonction
-- vérifie membre + CSE + module actif. FK composites (id, org_id) et (org_id, user_id)
-- vers les membres du MÊME CSE.
-- Super-admin : aucun accès (il n'est membre d'aucun CSE) ; rien à modérer pour lui.
-- Aucun impact sur la future migration de Kollex (tables propres au HUB).
-- Vérifié par supabase/tests/82_idees.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Catalogue des modules du socle
-- -----------------------------------------------------------------------------
insert into platform.modules (code, name) values ('idees', 'Boîte à idées');

-- -----------------------------------------------------------------------------
-- 2. Schémas
-- -----------------------------------------------------------------------------
create schema idees;
comment on schema idees is
  'Module Boîte à idées. Exposé par l''API ; aucun droit direct sur les tables ; fonctions security definer.';

create schema idees_private;
comment on schema idees_private is
  'Fonctions internes du module Boîte à idées. Jamais exposé par l''API.';

grant usage on schema idees to authenticated;

alter default privileges for role postgres in schema idees revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema idees revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema idees revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema idees_private revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema idees_private revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema idees_private revoke execute on functions from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Idées
-- -----------------------------------------------------------------------------
create table idees.ideas (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references platform.organizations (id) on delete cascade,
  -- Auteur, membre de CE CSE ; s'il quitte le CSE, l'idée reste sans auteur.
  user_id     uuid,
  title       text not null check (char_length(title) between 3 and 120 and title = btrim(title)),
  description text check (description is null or (char_length(description) between 1 and 1000 and description = btrim(description))),
  status      text not null default 'nouvelle'
              check (status in ('nouvelle', 'a_l_etude', 'retenue', 'realisee', 'non_retenue')),
  response    text check (response is null or (char_length(response) between 1 and 500 and response = btrim(response))),
  status_at   timestamptz,
  created_at  timestamptz not null default now(),
  unique (id, org_id),
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete set null (user_id)
);

create index ideas_org_created_idx on idees.ideas (org_id, created_at desc);
create index ideas_user_idx on idees.ideas (org_id, user_id);

comment on table idees.ideas is
  'Idées proposées par les membres d''un CSE. Aucun droit direct : lues et écrites par les fonctions de idees. '
  'user_id null = ancien membre.';

-- -----------------------------------------------------------------------------
-- 4. Votes positifs (un par membre et par idée)
-- -----------------------------------------------------------------------------
create table idees.votes (
  idea_id    uuid not null,
  org_id     uuid not null,
  user_id    uuid not null,
  created_at timestamptz not null default now(),
  primary key (idea_id, user_id),
  -- L'idée et le votant sont du MÊME CSE ; idée supprimée ou membre retiré : le vote disparaît.
  foreign key (idea_id, org_id) references idees.ideas (id, org_id) on delete cascade,
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete cascade
);

create index votes_idea_org_idx on idees.votes (idea_id, org_id);
create index votes_user_idx on idees.votes (org_id, user_id);

comment on table idees.votes is
  'Soutiens (votes positifs) des membres aux idées de leur CSE. Aucun droit direct : seuls le total et '
  '« mon vote » sortent, par idees.list_ideas.';

-- -----------------------------------------------------------------------------
-- 5. Fonction interne : fiche d'une idée telle que l'écran l'affiche
-- -----------------------------------------------------------------------------
create function idees_private.idea_json(p_idea uuid, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', i.id,
    'title', i.title,
    'description', i.description,
    'status', i.status,
    'response', i.response,
    'status_at', i.status_at,
    'created_at', i.created_at,
    'author', m.display_name,
    'mine', i.user_id is not null and i.user_id = p_user,
    'votes', (select count(*) from idees.votes v where v.idea_id = i.id and v.org_id = i.org_id),
    'voted', exists (select 1 from idees.votes v where v.idea_id = i.id and v.org_id = i.org_id and v.user_id = p_user))
    from idees.ideas i
    left join platform.memberships m on m.org_id = i.org_id and m.user_id = i.user_id
   where i.id = p_idea
$$;

comment on function idees_private.idea_json(uuid, uuid) is
  'Fiche d''une idée (auteur, total des soutiens, mon vote, ma propre idée). Interne.';

-- Contrôle commun : membre d'un CSE qui a le module actif ; renvoie son CSE.
create function idees_private.my_org()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_org uuid := platform_private.current_org_id();
begin
  if auth.uid() is null or v_org is null then
    raise exception 'Accès refusé.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('idees') then
    raise exception 'Module indisponible.' using errcode = 'insufficient_privilege';
  end if;
  return v_org;
end
$$;

comment on function idees_private.my_org() is
  'CSE de l''appelant s''il est membre et que la Boîte à idées y est active ; sinon erreur. Interne.';

-- -----------------------------------------------------------------------------
-- 6. Fonctions appelées par l'écran (authenticated)
-- -----------------------------------------------------------------------------
-- Idées du CSE de l'appelant (les plus récentes d'abord ; l'écran trie aussi par soutiens).
create function idees.list_ideas()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_org uuid := idees_private.my_org();
begin
  return jsonb_build_object(
    'is_admin', platform_private.is_org_admin(),
    'ideas', coalesce((select jsonb_agg(idees_private.idea_json(i.id, auth.uid()) order by i.created_at desc)
                         from (select x.id, x.created_at from idees.ideas x
                                where x.org_id = v_org order by x.created_at desc limit 500) i), '[]'::jsonb));
end
$$;

comment on function idees.list_ideas() is
  'Membre : idées de son CSE (500 dernières), avec auteur, total des soutiens et son vote ; is_admin pour l''écran.';

-- Proposer une idée.
create function idees.submit_idea(p_title text, p_description text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org   uuid := idees_private.my_org();
  v_title text := btrim(coalesce(p_title, ''));
  v_desc  text := nullif(btrim(coalesce(p_description, '')), '');
  v_id    uuid;
begin
  if char_length(v_title) < 3 or char_length(v_title) > 120 then
    raise exception 'Le titre doit faire entre 3 et 120 caractères.';
  end if;
  if v_desc is not null and char_length(v_desc) > 1000 then
    raise exception 'La description ne doit pas dépasser 1 000 caractères.';
  end if;
  -- Verrou sur la ligne du membre : deux envois simultanés passent l'un après l'autre.
  perform 1 from platform.memberships m where m.org_id = v_org and m.user_id = auth.uid() for update;
  if (select count(*) from idees.ideas i
       where i.org_id = v_org and i.user_id = auth.uid() and i.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'Vous avez déjà proposé 5 idées en 24 heures. Réessayez plus tard.';
  end if;
  insert into idees.ideas (org_id, user_id, title, description)
  values (v_org, auth.uid(), v_title, v_desc)
  returning id into v_id;
  return idees_private.idea_json(v_id, auth.uid());
end
$$;

comment on function idees.submit_idea(text, text) is
  'Membre : propose une idée à son CSE (titre 3-120, description facultative ≤ 1000, 5 idées max sur 24 h).';

-- Soutenir une idée (ou retirer son soutien).
create function idees.set_vote(p_idea uuid, p_vote boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := idees_private.my_org();
  i     idees.ideas;
begin
  select * into i from idees.ideas x where x.id = p_idea and x.org_id = v_org for share;
  if not found then
    raise exception 'Idée introuvable.';
  end if;
  if coalesce(p_vote, false) then
    if i.user_id = auth.uid() then
      raise exception 'Vous ne pouvez pas soutenir votre propre idée.';
    end if;
    if i.status in ('realisee', 'non_retenue') then
      raise exception 'Cette idée n''est plus ouverte aux soutiens.';
    end if;
    insert into idees.votes (idea_id, org_id, user_id) values (i.id, v_org, auth.uid())
    on conflict (idea_id, user_id) do nothing;
  else
    delete from idees.votes v where v.idea_id = i.id and v.org_id = v_org and v.user_id = auth.uid();
  end if;
  return idees_private.idea_json(i.id, auth.uid());
end
$$;

comment on function idees.set_vote(uuid, boolean) is
  'Membre : soutient (vote positif) une idée de son CSE ou retire son soutien. Pas sur sa propre idée, '
  'ni sur une idée réalisée ou non retenue.';

-- Statut et réponse des élus (admins du CSE).
create function idees.set_status(p_idea uuid, p_status text, p_response text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org  uuid := idees_private.my_org();
  v_resp text := nullif(btrim(coalesce(p_response, '')), '');
  i      idees.ideas;
begin
  if not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if p_status is null or p_status not in ('nouvelle', 'a_l_etude', 'retenue', 'realisee', 'non_retenue') then
    raise exception 'Statut inconnu.';
  end if;
  if v_resp is not null and char_length(v_resp) > 500 then
    raise exception 'La réponse ne doit pas dépasser 500 caractères.';
  end if;
  update idees.ideas x
     set status = p_status,
         response = v_resp,
         status_at = case when x.status is distinct from p_status or x.response is distinct from v_resp then now() else x.status_at end
   where x.id = p_idea and x.org_id = v_org
  returning * into i;
  if not found then
    raise exception 'Idée introuvable.';
  end if;
  perform platform_private.audit(v_org, 'idees_set_status',
    jsonb_build_object('idea_id', i.id, 'status', i.status, 'response', i.response is not null));
  return idees_private.idea_json(i.id, auth.uid());
end
$$;

comment on function idees.set_status(uuid, text, text) is
  'Admin du CSE : statut (nouvelle, à l''étude, retenue, réalisée, non retenue) et réponse facultative d''une idée ; journalisé.';

-- Retirer une idée : son auteur tant qu'elle est « nouvelle », ou un admin du CSE (journalisé).
create function idees.delete_idea(p_idea uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org   uuid := idees_private.my_org();
  v_admin boolean := platform_private.is_org_admin();
  i       idees.ideas;
begin
  select * into i from idees.ideas x where x.id = p_idea and x.org_id = v_org for update;
  if not found then
    raise exception 'Idée introuvable.';
  end if;
  if not v_admin then
    if i.user_id is distinct from auth.uid() then
      raise exception 'Seuls son auteur et les admins du CSE peuvent retirer cette idée.' using errcode = 'insufficient_privilege';
    end if;
    if i.status <> 'nouvelle' then
      raise exception 'Cette idée est déjà examinée par le CSE : elle ne peut plus être retirée.';
    end if;
  end if;
  delete from idees.ideas x where x.id = i.id and x.org_id = v_org;
  if v_admin and i.user_id is distinct from auth.uid() then
    perform platform_private.audit(v_org, 'idees_delete', jsonb_build_object('idea_id', i.id, 'title', i.title));
  end if;
  return jsonb_build_object('id', i.id, 'deleted', true);
end
$$;

comment on function idees.delete_idea(uuid) is
  'Auteur (idée « nouvelle ») ou admin du CSE (modération, journalisée) : retire une idée et ses soutiens.';

-- -----------------------------------------------------------------------------
-- 7. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
revoke all on all tables in schema idees, idees_private from public, anon, authenticated, service_role;
revoke execute on all functions in schema idees, idees_private from public, anon, authenticated, service_role;

grant execute on function
  idees.list_ideas(),
  idees.submit_idea(text, text),
  idees.set_vote(uuid, boolean),
  idees.set_status(uuid, text, text),
  idees.delete_idea(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- 8. RLS (second verrou) : activée, aucune politique (aucun accès direct)
-- -----------------------------------------------------------------------------
alter table idees.ideas enable row level security;
alter table idees.votes enable row level security;
