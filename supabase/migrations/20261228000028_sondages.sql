-- =============================================================================
-- HUB — Sondages et votes — Migration 28 : module SONDAGES
-- -----------------------------------------------------------------------------
-- Demande de Lucas (09/12/2026) : une brique « Sondages et votes » (choix de la
-- sortie, du cadeau de Noël, d'un thème…). L'admin du CSE crée un sondage (une
-- question, de 2 à 10 choix) ; les salariés votent depuis /sondages. Module du
-- catalogue (activé par CSE, tuile sur l'accueil), sur le modèle de JARGO
-- (migration 12). Modèle et décisions : docs/phases/plan-sondages.md.
--
-- Règles (hypothèses, à confirmer par Lucas : plan-sondages.md) :
--   • vote SECRET : personne, admin compris, ne voit qui a voté quoi ; seuls les
--     totaux par choix et le nombre de votants sont lus (sondages.get_polls) ;
--   • un choix, ou plusieurs si l'admin l'a permis (« plusieurs réponses ») ;
--   • on peut changer ou retirer son vote tant que le sondage est ouvert ;
--   • fin : date facultative (le sondage reste ouvert jusqu'à la fin de ce jour, à
--     Paris), ou clôture à la main par l'admin (et réouverture) ;
--   • résultats pour les salariés : après avoir voté, ou seulement à la clôture
--     (au choix de l'admin, sondage par sondage) ; les admins les voient toujours ;
--   • choix modifiables tant que personne n'a voté.
--
-- Deux schémas :
--   • sondages (exposé par l'API) : sondages (polls), choix (options), votes (votes),
--     avec org_id ; authenticated LIT sondages et choix ; les votes ne sont lisibles
--     par personne (vote secret) ; écritures par fonctions security definer.
--   • sondages_private (jamais exposé) : aide RLS (in_my_org) et fonctions internes.
--
-- Double verrou (comme le socle, PRONOS et JARGO) :
--   1. Droits SQL : anon n'a rien ; authenticated lit polls et options ; aucune
--      écriture directe ; aucun droit sur votes ni sur sondages_private (sauf l'aide RLS).
--   2. RLS : CSE de l'appelant ET module SONDAGES actif (non suspendu) ; super-admin :
--      sondages et choix de tous les CSE (comme le socle), jamais les votes.
-- Clés étrangères composites : un choix appartient à un sondage du MÊME CSE ; un vote
-- porte sur un choix de CE sondage et vient d'un membre du MÊME CSE.
-- Départ d'un membre : ses votes restent (résultats inchangés), anonymisés.
--
-- Fonctions appelées par l'API (authenticated) — exceptions voulues de l'advisor
-- « security definer function executable » (0029), listées dans plan-sondages.md et
-- contrôlées par supabase/tests/81_sondages.test.sql :
--   sondages.get_polls, sondages.vote, sondages.save_poll, sondages.set_poll_closed,
--   sondages.delete_poll, et l'aide RLS sondages_private.in_my_org.
-- Aucune fonction pour service_role. Aucune tâche pg_cron.
-- Aucun impact sur la future migration de Kollex (tables propres au HUB).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Catalogue des modules du socle
-- -----------------------------------------------------------------------------
insert into platform.modules (code, name) values ('sondages', 'Sondages');

-- -----------------------------------------------------------------------------
-- 2. Schémas
-- -----------------------------------------------------------------------------
create schema sondages;
comment on schema sondages is
  'Module SONDAGES : sondages et votes du CSE. Exposé par l''API ; GRANT explicites ; RLS sur toutes les tables.';

-- Aide RLS et fonctions internes : jamais exposé par l'API (scripts/check-exposed-schemas.mjs).
create schema sondages_private;
comment on schema sondages_private is
  'Fonctions d''aide RLS et internes du module SONDAGES. Jamais exposé par l''API.';

grant usage on schema sondages to authenticated, service_role;
grant usage on schema sondages_private to authenticated;

alter default privileges for role postgres in schema sondages revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema sondages revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema sondages revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema sondages_private revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema sondages_private revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema sondages_private revoke execute on functions from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Sondages
-- -----------------------------------------------------------------------------
create table sondages.polls (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references platform.organizations (id) on delete cascade,
  question           text not null check (char_length(question) between 1 and 200 and question = btrim(question)),
  description        text check (description is null or (char_length(description) between 1 and 1000 and description = btrim(description))),
  -- Plusieurs réponses possibles (cases à cocher) ou une seule.
  multiple           boolean not null default false,
  -- Résultats pour les salariés : après leur vote, ou seulement à la clôture.
  results_visibility text not null default 'apres_vote' check (results_visibility in ('apres_vote', 'a_la_cloture')),
  -- Fin automatique (facultative) : minuit à Paris après le dernier jour choisi.
  closes_at          timestamptz,
  -- Clôture à la main par l'admin (null = pas close à la main).
  closed_at          timestamptz,
  created_by         uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, org_id),
  -- L'auteur est un membre de CE CSE ; s'il quitte le CSE, le sondage reste.
  foreign key (created_by, org_id) references platform.memberships (user_id, org_id) on delete set null (created_by)
);

create index polls_org_created_idx on sondages.polls (org_id, created_at desc);
create index polls_created_by_idx on sondages.polls (created_by, org_id);

comment on table sondages.polls is
  'Sondages du CSE. Lus par les membres du CSE (module actif) ; écrits uniquement par save_poll, set_poll_closed et delete_poll.';

-- -----------------------------------------------------------------------------
-- 4. Choix d'un sondage (2 à 10, dans l'ordre de l'admin)
-- -----------------------------------------------------------------------------
create table sondages.options (
  id       uuid primary key default gen_random_uuid(),
  poll_id  uuid not null,
  org_id   uuid not null,
  position smallint not null check (position between 1 and 10),
  label    text not null check (char_length(label) between 1 and 120 and label = btrim(label)),
  unique (poll_id, position),
  unique (id, poll_id, org_id),
  -- Le choix est celui d'un sondage du MÊME CSE.
  foreign key (poll_id, org_id) references sondages.polls (id, org_id) on delete cascade
);

create index options_org_idx on sondages.options (org_id);

comment on table sondages.options is
  'Choix proposés par un sondage. Lus avec le sondage ; écrits uniquement par save_poll.';

-- -----------------------------------------------------------------------------
-- 5. Votes (secrets : aucune lecture directe, pour personne)
-- -----------------------------------------------------------------------------
-- Une ligne par choix coché. Départ du CSE (memberships supprimée) : user_id passe à
-- null (irréversible) ; le vote compte toujours dans les résultats.
create table sondages.votes (
  id         uuid primary key default gen_random_uuid(),
  poll_id    uuid not null,
  option_id  uuid not null,
  org_id     uuid not null,
  user_id    uuid,
  -- Bulletin : les choix cochés en un même vote le partagent ; compte les votants,
  -- même après l'anonymisation d'un départ.
  ballot_id  uuid not null,
  created_at timestamptz not null default now(),
  unique (option_id, user_id),
  -- Le choix est un choix de CE sondage, du MÊME CSE.
  foreign key (option_id, poll_id, org_id) references sondages.options (id, poll_id, org_id) on delete cascade,
  -- Le votant est un membre du MÊME CSE.
  foreign key (user_id, org_id) references platform.memberships (user_id, org_id) on delete set null (user_id)
);

create index votes_poll_user_idx on sondages.votes (poll_id, user_id);
create index votes_user_idx on sondages.votes (user_id, org_id);
create index votes_option_idx on sondages.votes (option_id, poll_id, org_id);

comment on table sondages.votes is
  'Votes des salariés (un par choix coché). Vote secret : aucun droit de lecture pour les rôles de l''API ; '
  'lus en totaux par get_polls, écrits uniquement par vote.';

-- -----------------------------------------------------------------------------
-- 6. Aide RLS et fonctions internes
-- -----------------------------------------------------------------------------
-- Vrai si SONDAGES est actif pour le CSE de l'appelant et que la ligne est de ce CSE.
create function sondages_private.in_my_org(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org is not null
     and p_org = platform_private.current_org_id()
     and platform_private.module_enabled('sondages')
$$;
comment on function sondages_private.in_my_org(uuid) is
  'Aide RLS : la ligne est du CSE de l''appelant et le module SONDAGES y est actif.';

-- Sondage ouvert : ni clos à la main, ni passé sa date de fin.
create function sondages_private.is_open(p sondages.polls)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p.closed_at is null and (p.closes_at is null or p.closes_at > now())
$$;
comment on function sondages_private.is_open(sondages.polls) is
  'Interne : vrai si le sondage accepte encore des votes.';

-- Membre du CSE avec le module actif ; sinon erreur. Renvoie le CSE.
create function sondages_private.require_member()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid := platform_private.current_org_id();
begin
  if v_org is null or auth.uid() is null or not platform_private.module_enabled('sondages') then
    raise exception 'Action réservée aux membres du CSE.' using errcode = 'insufficient_privilege';
  end if;
  return v_org;
end
$$;
comment on function sondages_private.require_member() is
  'Interne : CSE de l''appelant, membre avec le module SONDAGES actif ; sinon erreur.';

-- Admin du CSE avec le module actif ; sinon erreur. Renvoie le CSE.
create function sondages_private.require_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid := sondages_private.require_member();
begin
  if not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  return v_org;
end
$$;
comment on function sondages_private.require_admin() is
  'Interne : CSE de l''appelant, admin avec le module SONDAGES actif ; sinon erreur.';

-- -----------------------------------------------------------------------------
-- 7. Lire les sondages du CSE (membre)
--    Pour chaque sondage : question, réglages, ouvert ou non, choix, ses propres
--    choix, nombre de votants ; totaux par choix seulement s'ils sont visibles :
--    admin du CSE toujours ; salarié après son vote (« apres_vote ») ou une fois le
--    sondage clos. Jamais qui a voté quoi.
--    Ordre : ouverts d'abord (les plus récents en premier), puis clos.
-- -----------------------------------------------------------------------------
create function sondages.get_polls()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org   uuid := sondages_private.require_member();
  v_uid   uuid := auth.uid();
  v_admin boolean := platform_private.is_org_admin();
begin
  return coalesce((
    select jsonb_agg(x.item order by x.ouvert desc, x.created_at desc)
      from (
        select p.created_at,
               sondages_private.is_open(p) as ouvert,
               jsonb_build_object(
                 'id', p.id,
                 'question', p.question,
                 'description', p.description,
                 'multiple', p.multiple,
                 'results_visibility', p.results_visibility,
                 'closes_at', p.closes_at,
                 'closed_at', p.closed_at,
                 'created_at', p.created_at,
                 'open', sondages_private.is_open(p),
                 'voters', (select count(distinct v.ballot_id) from sondages.votes v where v.poll_id = p.id and v.org_id = v_org),
                 'my_votes', coalesce((select jsonb_agg(v.option_id order by o.position)
                                         from sondages.votes v join sondages.options o on o.id = v.option_id
                                        where v.poll_id = p.id and v.org_id = v_org and v.user_id = v_uid), '[]'::jsonb),
                 'results_visible', r.visible,
                 'options', coalesce((select jsonb_agg(jsonb_build_object(
                                               'id', o.id,
                                               'label', o.label,
                                               'votes', case when r.visible
                                                             then (select count(*) from sondages.votes v where v.option_id = o.id and v.org_id = v_org)
                                                        end)
                                             order by o.position)
                                        from sondages.options o where o.poll_id = p.id and o.org_id = v_org), '[]'::jsonb)
               ) as item
          from sondages.polls p
          cross join lateral (
            select v_admin
                or not sondages_private.is_open(p)
                or (p.results_visibility = 'apres_vote'
                    and exists (select 1 from sondages.votes v where v.poll_id = p.id and v.org_id = v_org and v.user_id = v_uid))
                   as visible
          ) r
         where p.org_id = v_org
      ) x
  ), '[]'::jsonb);
end
$$;
comment on function sondages.get_polls() is
  'Membre du CSE (module actif) : sondages de son CSE, ses votes, nombre de votants ; totaux par choix '
  'si visibles (admin ; salarié après son vote ou à la clôture). Jamais qui a voté quoi.';

-- -----------------------------------------------------------------------------
-- 8. Voter (membre) : remplace ses votes sur ce sondage.
--    p_options vide = retirer son vote. Sondage ouvert ; choix de CE sondage ;
--    un seul choix sauf sondage à plusieurs réponses.
-- -----------------------------------------------------------------------------
create function sondages.vote(p_poll_id uuid, p_option_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org     uuid := sondages_private.require_member();
  v_uid     uuid := auth.uid();
  v_options uuid[];
  v_ballot  uuid := gen_random_uuid();
  p         sondages.polls;
begin
  select * into p from sondages.polls x where x.id = p_poll_id and x.org_id = v_org for share;
  if not found then
    raise exception 'Sondage introuvable.';
  end if;
  if not sondages_private.is_open(p) then
    raise exception 'Ce sondage est clos.';
  end if;

  select coalesce(array_agg(distinct o), '{}') into v_options from unnest(coalesce(p_option_ids, '{}')) o where o is not null;
  if cardinality(v_options) > 1 and not p.multiple then
    raise exception 'Un seul choix possible pour ce sondage.';
  end if;
  if exists (select 1 from unnest(v_options) o
              where not exists (select 1 from sondages.options x where x.id = o and x.poll_id = p.id and x.org_id = v_org)) then
    raise exception 'Choix introuvable.';
  end if;

  -- Deux votes simultanés du même salarié sur ce sondage passent l'un après l'autre.
  perform pg_advisory_xact_lock(hashtextextended(p.id::text || ':' || v_uid::text, 0));

  delete from sondages.votes v where v.poll_id = p.id and v.org_id = v_org and v.user_id = v_uid;
  insert into sondages.votes (poll_id, option_id, org_id, user_id, ballot_id)
  select p.id, o, v_org, v_uid, v_ballot from unnest(v_options) o;

  return jsonb_build_object('poll_id', p.id, 'my_votes', to_jsonb(v_options));
end
$$;
comment on function sondages.vote(uuid, uuid[]) is
  'Membre du CSE (module actif) : vote (ou retire son vote avec une liste vide) sur un sondage ouvert de son CSE.';

-- -----------------------------------------------------------------------------
-- 9. Créer ou modifier un sondage (admin du CSE)
--    p_closes_on : dernier jour de vote (heure de Paris), null = pas de date de fin.
--    Les choix (2 à 10, distincts) ne changent plus une fois un vote enregistré.
--    Journalisé (create_poll / update_poll).
-- -----------------------------------------------------------------------------
create function sondages.save_poll(
  p_id uuid,
  p_question text,
  p_description text,
  p_options text[],
  p_multiple boolean,
  p_results_visibility text,
  p_closes_on date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org         uuid := sondages_private.require_admin();
  v_question    text := btrim(coalesce(p_question, ''));
  v_description text := nullif(btrim(replace(coalesce(p_description, ''), E'\r\n', E'\n'), E' \t\n\r'), '');
  v_visibility  text := coalesce(p_results_visibility, 'apres_vote');
  v_closes_at   timestamptz := case when p_closes_on is null then null else (p_closes_on + 1)::timestamp at time zone 'Europe/Paris' end;
  v_options     text[];
  v_current     text[];
  v_has_votes   boolean;
  p             sondages.polls;
begin
  if v_question = '' then raise exception 'Écrivez la question du sondage.'; end if;
  if char_length(v_question) > 200 then raise exception 'La question ne doit pas dépasser 200 caractères.'; end if;
  if char_length(v_description) > 1000 then raise exception 'La précision ne doit pas dépasser 1000 caractères.'; end if;
  if v_visibility not in ('apres_vote', 'a_la_cloture') then raise exception 'Réglage des résultats invalide.'; end if;

  -- Choix : espaces retirés, lignes vides ignorées, ordre gardé.
  select coalesce(array_agg(btrim(o) order by n), '{}') into v_options
    from unnest(coalesce(p_options, '{}')) with ordinality as t(o, n)
   where btrim(coalesce(o, '')) <> '';
  if cardinality(v_options) < 2 then raise exception 'Proposez au moins 2 choix.'; end if;
  if cardinality(v_options) > 10 then raise exception 'Proposez 10 choix au plus.'; end if;
  if exists (select 1 from unnest(v_options) o where char_length(o) > 120) then
    raise exception 'Un choix ne doit pas dépasser 120 caractères.';
  end if;
  if (select count(distinct lower(o)) from unnest(v_options) o) < cardinality(v_options) then
    raise exception 'Deux choix sont identiques.';
  end if;

  if p_id is null then
    if v_closes_at is not null and v_closes_at <= now() then
      raise exception 'La date de fin est déjà passée.';
    end if;
    insert into sondages.polls (org_id, question, description, multiple, results_visibility, closes_at, created_by)
    values (v_org, v_question, v_description, coalesce(p_multiple, false), v_visibility, v_closes_at, auth.uid())
    returning * into p;
    insert into sondages.options (poll_id, org_id, position, label)
    select p.id, v_org, n, o from unnest(v_options) with ordinality as t(o, n);
    perform platform_private.audit(v_org, 'create_poll', jsonb_build_object('poll_id', p.id));
    return jsonb_build_object('id', p.id);
  end if;

  select * into p from sondages.polls x where x.id = p_id and x.org_id = v_org for update;
  if not found then
    raise exception 'Sondage introuvable.';
  end if;
  v_has_votes := exists (select 1 from sondages.votes v where v.poll_id = p.id and v.org_id = v_org);
  select coalesce(array_agg(o.label order by o.position), '{}') into v_current
    from sondages.options o where o.poll_id = p.id and o.org_id = v_org;

  if v_has_votes then
    if v_options is distinct from v_current then
      raise exception 'Des votes sont déjà enregistrés : les choix ne peuvent plus changer.';
    end if;
    if coalesce(p_multiple, false) <> p.multiple then
      raise exception 'Des votes sont déjà enregistrés : le nombre de réponses ne peut plus changer.';
    end if;
  elsif v_options is distinct from v_current then
    delete from sondages.options o where o.poll_id = p.id and o.org_id = v_org;
    insert into sondages.options (poll_id, org_id, position, label)
    select p.id, v_org, n, o from unnest(v_options) with ordinality as t(o, n);
  end if;

  update sondages.polls x
     set question = v_question, description = v_description, multiple = coalesce(p_multiple, false),
         results_visibility = v_visibility, closes_at = v_closes_at, updated_at = now()
   where x.id = p.id and x.org_id = v_org;
  perform platform_private.audit(v_org, 'update_poll', jsonb_build_object('poll_id', p.id));
  return jsonb_build_object('id', p.id);
end
$$;
comment on function sondages.save_poll(uuid, text, text, text[], boolean, text, date) is
  'Admin du CSE (module actif) : crée (p_id null) ou modifie un sondage ; choix figés après le premier vote ; journalisé.';

-- -----------------------------------------------------------------------------
-- 10. Clore ou rouvrir un sondage (admin du CSE). Rouvrir : seulement si la date
--     de fin n'est pas passée (sinon la modifier d'abord). Journalisé.
-- -----------------------------------------------------------------------------
create function sondages.set_poll_closed(p_id uuid, p_closed boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := sondages_private.require_admin();
  p     sondages.polls;
begin
  if p_closed is null then
    raise exception 'État invalide.';
  end if;
  select * into p from sondages.polls x where x.id = p_id and x.org_id = v_org for update;
  if not found then
    raise exception 'Sondage introuvable.';
  end if;
  if not p_closed and p.closes_at is not null and p.closes_at <= now() then
    raise exception 'La date de fin est passée : changez-la pour rouvrir le sondage.';
  end if;
  update sondages.polls x
     set closed_at = case when p_closed then coalesce(x.closed_at, now()) end, updated_at = now()
   where x.id = p.id and x.org_id = v_org;
  perform platform_private.audit(v_org, case when p_closed then 'close_poll' else 'reopen_poll' end,
                                 jsonb_build_object('poll_id', p.id));
  return jsonb_build_object('id', p.id, 'closed', p_closed);
end
$$;
comment on function sondages.set_poll_closed(uuid, boolean) is
  'Admin du CSE (module actif) : clôt ou rouvre un sondage de son CSE ; journalisé.';

-- -----------------------------------------------------------------------------
-- 11. Supprimer un sondage (admin du CSE) : choix et votes compris. Journalisé.
-- -----------------------------------------------------------------------------
create function sondages.delete_poll(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := sondages_private.require_admin();
  p     sondages.polls;
begin
  delete from sondages.polls x where x.id = p_id and x.org_id = v_org returning * into p;
  if not found then
    raise exception 'Sondage introuvable.';
  end if;
  perform platform_private.audit(v_org, 'delete_poll', jsonb_build_object('poll_id', p.id, 'question', p.question));
  return jsonb_build_object('id', p.id);
end
$$;
comment on function sondages.delete_poll(uuid) is
  'Admin du CSE (module actif) : supprime un sondage de son CSE, ses choix et ses votes ; journalisé.';

-- -----------------------------------------------------------------------------
-- 12. Droits SQL (premier verrou) : liste fermée
-- -----------------------------------------------------------------------------
revoke all on sondages.polls, sondages.options, sondages.votes from public, anon, authenticated, service_role;
grant select on sondages.polls, sondages.options to authenticated;

revoke execute on all functions in schema sondages from public, anon, authenticated, service_role;
revoke execute on all functions in schema sondages_private from public, anon, authenticated, service_role;
grant execute on function sondages.get_polls() to authenticated;
grant execute on function sondages.vote(uuid, uuid[]) to authenticated;
grant execute on function sondages.save_poll(uuid, text, text, text[], boolean, text, date) to authenticated;
grant execute on function sondages.set_poll_closed(uuid, boolean) to authenticated;
grant execute on function sondages.delete_poll(uuid) to authenticated;
grant execute on function sondages_private.in_my_org(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 13. Politiques RLS (second verrou) : lecture seule, aucune politique d'écriture
-- -----------------------------------------------------------------------------
alter table sondages.polls enable row level security;
alter table sondages.options enable row level security;
alter table sondages.votes enable row level security;

-- Membres du CSE (module actif) ; super-admin : tout (l'application filtre en plus
-- sur l'org_id du CSE résolu).
create policy polls_select on sondages.polls for select to authenticated
  using (sondages_private.in_my_org(org_id) or (select platform_private.is_platform_admin()));

create policy options_select on sondages.options for select to authenticated
  using (sondages_private.in_my_org(org_id) or (select platform_private.is_platform_admin()));

-- votes : aucune politique (et aucun droit) : vote secret, lu en totaux par get_polls.
