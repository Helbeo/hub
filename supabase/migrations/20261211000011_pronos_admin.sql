-- =============================================================================
-- HUB — PRONOS P3 — Migration 11 : fonctions admin du concours
-- -----------------------------------------------------------------------------
-- Plan et décisions : docs/phases/plan-p3.md.
--
-- Qui : les admins du CSE (platform_private.is_org_admin), PRONOS actif pour leur
-- CSE. Le rôle « animateur » viendra du socle (besoins-socle-pronos.md, besoin 1).
-- Le super-admin n'a pas de fonction ici : il agit comme Éditeur sur le catalogue.
--
-- Décisions de Lucas (06/12/2026) :
--   1. Barème (points, coefficients, option 1-1) modifiable en brouillon SEULEMENT :
--      figé dès l'ouverture, car les participants ont accepté un règlement qui le décrit.
--   2. Concours sur une compétition : toutes les rencontres du catalogue deviennent des
--      questions à la création. Retirer une rencontre = l'annuler (elle reste en base, la
--      synchronisation ne la remet pas) ; pronos.sync_contest_matches ajoute celles
--      arrivées depuis au catalogue.
--   3. Un participant exclu peut être réintégré ; il retrouve ses points (recalcul).
--
-- Règles héritées :
--   • une question RÉVÉLÉE ne se modifie plus (ni locks_at, ni libellé, ni points) et
--     ne rouvre jamais (plan-p2.md, 2 bis) ;
--   • une question libre ne se résout qu'une fois verrouillée : la résoudre plus tôt
--     révélerait la réponse et les pronostics avant l'heure ;
--   • « Qui se qualifie ? » : question à choix (les deux équipes), sans coefficient,
--     liée à son match (about_match_id) : sa clôture suit le coup d'envoi, même si le
--     match est déplacé, et un match qui n'est plus « prevu » ferme la saisie, comme
--     pour une question de score.
--
-- Isolation : chaque fonction part du CSE de l'appelant (current_org_id) et ne trouve
-- que les lignes de ce CSE ; un identifiant d'un autre CSE donne « introuvable », comme
-- un identifiant inexistant (aucune énumération). Toutes les actions sont journalisées
-- (platform.audit_log, actions pronos_*).
-- Vérifié par supabase/tests/62_pronos_admin.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. « Qui se qualifie ? » : lien avec le match
-- -----------------------------------------------------------------------------
alter table pronos.questions
  add column about_match_id uuid references pronos.matches (id),
  add constraint questions_about_match_choice check (about_match_id is null or (match_id is null and kind = 'choix')),
  add constraint questions_about_match_unique unique (contest_id, about_match_id);

create index questions_about_match_idx on pronos.questions (about_match_id);

comment on column pronos.questions.about_match_id is
  '« Qui se qualifie ? » : match concerné. locks_at suit son coup d''envoi tant que la question n''est pas révélée ; '
  'la saisie ferme si le match n''est plus « prevu ».';

-- Saisie close : en plus des cas de P1, match d'une question « Qui se qualifie ? »
-- qui n'est plus « prevu » (reporté, annulé, commencé).
create or replace function pronos_private.question_closed(p_question uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select q.revealed_at is not null
           or pronos_private.reveal_condition(m.kickoff_at, m.status, q.locks_at, q.status)
           or now() >= coalesce(m.kickoff_at, q.locks_at)
           or q.status <> 'ouverte'
           or coalesce(m.status <> 'prevu', false)
           or coalesce(am.status <> 'prevu', false)
      from pronos.questions q
      left join pronos.matches m on m.id = q.match_id
      left join pronos.matches am on am.id = q.about_match_id
     where q.id = p_question), true)
$$;

comment on function pronos_private.question_closed(uuid) is
  'Vrai si la saisie est impossible (révélée, coup d''envoi ou locks_at passé, question non ouverte, match ou match '
  'de « Qui se qualifie ? » pas « prevu »). Utilisée par save_prediction.';

-- Le coup d'envoi d'un match change : les questions « Qui se qualifie ? » non
-- révélées suivent (une question révélée garde sa date : elle ne rouvre jamais).
create function pronos_private.matches_sync_qualifier_locks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update pronos.questions q
     set locks_at = new.kickoff_at
   where q.about_match_id = new.id
     and q.locks_at is distinct from new.kickoff_at
     and not pronos_private.question_revealed(q.id);
  return null;
end
$$;

create trigger matches_sync_qualifier_locks
  after update of kickoff_at on pronos.matches
  for each row execute function pronos_private.matches_sync_qualifier_locks();

-- -----------------------------------------------------------------------------
-- 2. Contrôles communs (internes)
-- -----------------------------------------------------------------------------
-- CSE de l'appelant, s'il en est admin et que PRONOS y est actif.
create function pronos_private.admin_org()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_org uuid := platform_private.current_org_id();
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('pronos') then
    raise exception 'Module indisponible.';
  end if;
  return v_org;
end
$$;

-- Concours du CSE de l'appelant, verrouillé pour la durée de l'action.
create function pronos_private.admin_contest(p_contest uuid)
returns pronos.contests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := pronos_private.admin_org();
  v_c   pronos.contests%rowtype;
begin
  select * into v_c from pronos.contests c where c.id = p_contest and c.org_id = v_org for update;
  if not found then
    raise exception 'Concours introuvable.';
  end if;
  return v_c;
end
$$;

-- Question du CSE de l'appelant (et son concours, verrouillé), refusée si le concours est terminé.
create function pronos_private.admin_question(p_question uuid)
returns pronos.questions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := pronos_private.admin_org();
  v_q   pronos.questions%rowtype;
  v_c   pronos.contests%rowtype;
begin
  select * into v_q from pronos.questions q where q.id = p_question and q.org_id = v_org;
  if not found then
    raise exception 'Question introuvable.';
  end if;
  select * into v_c from pronos.contests c where c.id = v_q.contest_id for update;
  select * into v_q from pronos.questions q where q.id = p_question for update;
  if v_c.status = 'termine' then
    raise exception 'Concours terminé.';
  end if;
  return v_q;
end
$$;

-- Ajoute au concours les rencontres de sa compétition qui n'y sont pas encore
-- (les matchs annulés au catalogue exceptés). Une rencontre annulée dans le concours
-- y reste : elle n'est pas remise.
create function pronos_private.add_match_questions(p_contest uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c   pronos.contests%rowtype;
  v_pos integer;
  v_n   integer;
begin
  select * into v_c from pronos.contests c where c.id = p_contest;
  if v_c.competition_id is null then
    return 0;
  end if;
  select coalesce(max(q.position), 0) into v_pos from pronos.questions q where q.contest_id = v_c.id;
  insert into pronos.questions (org_id, contest_id, kind, match_id, competition_id, position)
  select v_c.org_id, v_c.id, 'score', m.id, m.competition_id,
         v_pos + row_number() over (order by m.kickoff_at, m.id)
    from pronos.matches m
   where m.competition_id = v_c.competition_id
     and m.status <> 'annule'
     and not exists (select 1 from pronos.questions x where x.contest_id = v_c.id and x.match_id = m.id)
  on conflict (contest_id, match_id) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

-- Validation d'une date de verrouillage de question libre.
create function pronos_private.check_locks_at(p_locks_at timestamptz, p_contest pronos.contests)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_locks_at is null or p_locks_at <= now() then
    raise exception 'La date de verrouillage doit être dans le futur.';
  end if;
  if p_locks_at > p_contest.closes_at then
    raise exception 'La question doit se verrouiller avant la clôture du concours.';
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 3. Concours : créer, synchroniser les rencontres, modifier, règlement, statut
-- -----------------------------------------------------------------------------
create function pronos.create_contest(
  p_kind           text,
  p_title          text,
  p_competition_id uuid default null,
  p_closes_at      timestamptz default null,
  p_resolves_at    timestamptz default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org     uuid := pronos_private.admin_org();
  v_comp    pronos.competitions%rowtype;
  v_closes  timestamptz := p_closes_at;
  v_resolve timestamptz := p_resolves_at;
  v_title   text := btrim(coalesce(p_title, ''));
  v_id      uuid;
  v_n       integer := 0;
begin
  if p_kind is null or p_kind not in ('evenement', 'quotidien') then
    raise exception 'Type de concours invalide.';
  end if;
  if char_length(v_title) not between 1 and 120 then
    raise exception 'Titre invalide (1 à 120 caractères).';
  end if;
  if p_kind = 'evenement' then
    select * into v_comp from pronos.competitions c where c.id = p_competition_id;
    if not found then
      raise exception 'Compétition introuvable.';
    end if;
    v_closes := coalesce(v_closes, v_comp.ends_at);
    v_resolve := coalesce(v_resolve, greatest(v_closes, v_comp.ends_at) + interval '1 day');
  else
    if p_competition_id is not null then
      raise exception 'Un concours quotidien n''est lié à aucune compétition.';
    end if;
    if v_closes is null then
      raise exception 'Date de clôture requise.';
    end if;
    v_resolve := coalesce(v_resolve, v_closes);
  end if;
  if v_closes <= now() then
    raise exception 'La date de clôture doit être dans le futur.';
  end if;
  if v_resolve < v_closes then
    raise exception 'La date de résolution doit suivre la clôture.';
  end if;

  insert into pronos.contests (org_id, kind, competition_id, title, status, closes_at, resolves_at, created_by)
  values (v_org, p_kind, p_competition_id, v_title, 'brouillon', v_closes, v_resolve, auth.uid())
  returning id into v_id;

  if p_kind = 'evenement' then
    v_n := pronos_private.add_match_questions(v_id);
  end if;

  perform platform_private.audit(v_org, 'pronos_create_contest',
    jsonb_build_object('contest_id', v_id, 'kind', p_kind, 'match_questions', v_n));
  return v_id;
end
$$;

comment on function pronos.create_contest(text, text, uuid, timestamptz, timestamptz) is
  'Admin du CSE : crée un concours en brouillon. Sur une compétition, toutes ses rencontres deviennent des questions.';

create function pronos.sync_contest_matches(p_contest uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c pronos.contests%rowtype := pronos_private.admin_contest(p_contest);
  v_n integer;
begin
  if v_c.kind <> 'evenement' then
    raise exception 'Ce concours n''est lié à aucune compétition.';
  end if;
  if v_c.status = 'termine' then
    raise exception 'Concours terminé.';
  end if;
  v_n := pronos_private.add_match_questions(v_c.id);
  perform platform_private.audit(v_c.org_id, 'pronos_sync_contest_matches',
    jsonb_build_object('contest_id', v_c.id, 'added', v_n));
  return v_n;
end
$$;

comment on function pronos.sync_contest_matches(uuid) is
  'Admin du CSE : ajoute au concours les rencontres arrivées au catalogue depuis sa création (jamais celles annulées dans le concours).';

-- Paramètre null = inchangé. Barème : brouillon seulement (décision 1).
create function pronos.update_contest(
  p_contest               uuid,
  p_title                 text default null,
  p_closes_at             timestamptz default null,
  p_resolves_at           timestamptz default null,
  p_points_exact          smallint default null,
  p_points_outcome        smallint default null,
  p_points_goal_diff      smallint default null,
  p_stage_multipliers     jsonb default null,
  p_default_score_enabled boolean default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c       pronos.contests%rowtype := pronos_private.admin_contest(p_contest);
  v_title   text := coalesce(btrim(p_title), v_c.title);
  v_closes  timestamptz := coalesce(p_closes_at, v_c.closes_at);
  v_resolve timestamptz := coalesce(p_resolves_at, v_c.resolves_at);
  v_changes jsonb := '{}'::jsonb;
begin
  if v_c.status = 'termine' then
    raise exception 'Concours terminé.';
  end if;
  if num_nonnulls(p_points_exact, p_points_outcome, p_points_goal_diff, p_stage_multipliers, p_default_score_enabled) > 0 then
    if v_c.status <> 'brouillon' then
      raise exception 'Barème figé : le concours est ouvert.';
    end if;
    if p_points_exact not between 0 and 100 or p_points_outcome not between 0 and 100
       or p_points_goal_diff not between 0 and 100 then
      raise exception 'Points invalides (0 à 100).';
    end if;
    if p_stage_multipliers is not null then
      if not pronos_private.valid_stage_multipliers(p_stage_multipliers) then
        raise exception 'Coefficients invalides : entiers de 1 à 10.';
      end if;
      if exists (select 1 from jsonb_object_keys(p_stage_multipliers) k
                  where not exists (select 1 from pronos.stages s
                                     where s.competition_id = v_c.competition_id and s.code = k)) then
        raise exception 'Coefficient pour une phase inconnue de la compétition.';
      end if;
    end if;
  end if;
  if char_length(v_title) not between 1 and 120 then
    raise exception 'Titre invalide (1 à 120 caractères).';
  end if;
  if p_closes_at is not null and v_closes < v_c.starts_at then
    raise exception 'La clôture ne peut pas précéder le début du concours.';
  end if;
  if v_resolve < v_closes then
    raise exception 'La date de résolution doit suivre la clôture.';
  end if;

  update pronos.contests c
     set title = v_title,
         closes_at = v_closes,
         resolves_at = v_resolve,
         points_exact = coalesce(p_points_exact, c.points_exact),
         points_outcome = coalesce(p_points_outcome, c.points_outcome),
         points_goal_diff = coalesce(p_points_goal_diff, c.points_goal_diff),
         stage_multipliers = coalesce(p_stage_multipliers, c.stage_multipliers),
         default_score_enabled = coalesce(p_default_score_enabled, c.default_score_enabled)
   where c.id = v_c.id;

  v_changes := jsonb_strip_nulls(jsonb_build_object(
    'title', p_title, 'closes_at', p_closes_at, 'resolves_at', p_resolves_at,
    'points_exact', p_points_exact, 'points_outcome', p_points_outcome, 'points_goal_diff', p_points_goal_diff,
    'stage_multipliers', p_stage_multipliers, 'default_score_enabled', p_default_score_enabled));
  perform platform_private.audit(v_c.org_id, 'pronos_update_contest',
    jsonb_build_object('contest_id', v_c.id, 'changes', v_changes));
end
$$;

comment on function pronos.update_contest(uuid, text, timestamptz, timestamptz, smallint, smallint, smallint, jsonb, boolean) is
  'Admin du CSE : modifie un concours (null = inchangé). Barème (points, coefficients, 1-1) en brouillon seulement.';

-- Nouvelle version du règlement : les participants devront l'accepter (save_prediction).
create function pronos.publish_rules(p_contest uuid, p_body text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c       pronos.contests%rowtype := pronos_private.admin_contest(p_contest);
  v_body    text := btrim(coalesce(p_body, ''));
  v_version integer;
begin
  if v_c.status = 'termine' then
    raise exception 'Concours terminé.';
  end if;
  if char_length(v_body) not between 1 and 50000 then
    raise exception 'Règlement vide ou trop long (50 000 caractères au plus).';
  end if;
  select coalesce(max(r.version), 0) + 1 into v_version from pronos.contest_rules r where r.contest_id = v_c.id;
  insert into pronos.contest_rules (contest_id, org_id, version, body)
  values (v_c.id, v_c.org_id, v_version, v_body);
  perform platform_private.audit(v_c.org_id, 'pronos_publish_rules',
    jsonb_build_object('contest_id', v_c.id, 'version', v_version));
  return v_version;
end
$$;

comment on function pronos.publish_rules(uuid, text) is
  'Admin du CSE : publie une nouvelle version du règlement (les participants devront l''accepter de nouveau).';

-- brouillon → ouvert (règlement publié, au moins une question), ouvert → termine. Jamais en arrière.
create function pronos.set_contest_status(p_contest uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_c pronos.contests%rowtype := pronos_private.admin_contest(p_contest);
begin
  if not ((v_c.status = 'brouillon' and p_status = 'ouvert') or (v_c.status = 'ouvert' and p_status = 'termine')) then
    raise exception 'Changement de statut impossible.';
  end if;
  if p_status = 'ouvert' then
    if not exists (select 1 from pronos.contest_rules r where r.contest_id = v_c.id) then
      raise exception 'Publiez le règlement avant d''ouvrir le concours.';
    end if;
    if not exists (select 1 from pronos.questions q where q.contest_id = v_c.id and q.status <> 'annulee') then
      raise exception 'Ajoutez au moins une question avant d''ouvrir le concours.';
    end if;
  end if;
  update pronos.contests c set status = p_status where c.id = v_c.id;
  perform platform_private.audit(v_c.org_id, 'pronos_set_contest_status',
    jsonb_build_object('contest_id', v_c.id, 'from', v_c.status, 'to', p_status));
end
$$;

comment on function pronos.set_contest_status(uuid, text) is
  'Admin du CSE : ouvre (règlement publié requis) puis termine un concours. Aucun retour en arrière.';

-- -----------------------------------------------------------------------------
-- 4. Questions : ajouter, « Qui se qualifie ? », modifier, résoudre, annuler, supprimer
-- -----------------------------------------------------------------------------
-- Question libre : choix (2 à 50 réponses), oui/non, nombre, ou score d'une affiche
-- hors catalogue. Verrouillage par défaut : clôture du concours.
create function pronos.add_question(
  p_contest  uuid,
  p_kind     text,
  p_label    text,
  p_locks_at timestamptz default null,
  p_points   smallint default 3,
  p_choices  text[] default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c       pronos.contests%rowtype := pronos_private.admin_contest(p_contest);
  v_label   text := btrim(coalesce(p_label, ''));
  v_locks   timestamptz := coalesce(p_locks_at, v_c.closes_at);
  v_choices text[];
  v_id      uuid;
begin
  if v_c.status = 'termine' then
    raise exception 'Concours terminé.';
  end if;
  if p_kind is null or p_kind not in ('score', 'choix', 'oui_non', 'nombre') then
    raise exception 'Type de question invalide.';
  end if;
  if char_length(v_label) not between 1 and 200 then
    raise exception 'Libellé invalide (1 à 200 caractères).';
  end if;
  perform pronos_private.check_locks_at(v_locks, v_c);
  if p_points is null or p_points not between 0 and 100 then
    raise exception 'Points invalides (0 à 100).';
  end if;

  select coalesce(array_agg(t.l order by t.o), '{}') into v_choices
    from (select btrim(x) as l, min(o) as o from unnest(p_choices) with ordinality as u (x, o) group by btrim(x)) t;
  if p_kind = 'choix' then
    if cardinality(v_choices) <> cardinality(coalesce(p_choices, '{}'))
       or cardinality(v_choices) not between 2 and 50
       or exists (select 1 from unnest(v_choices) l where char_length(l) not between 1 and 120) then
      raise exception 'Une question à choix demande de 2 à 50 réponses distinctes (120 caractères au plus).';
    end if;
  elsif cardinality(coalesce(p_choices, '{}')) > 0 then
    raise exception 'Seules les questions à choix ont des réponses proposées.';
  end if;

  insert into pronos.questions (org_id, contest_id, kind, label, locks_at, points, position)
  values (v_c.org_id, v_c.id, p_kind, v_label, v_locks, p_points,
          (select coalesce(max(q.position), 0) + 1 from pronos.questions q where q.contest_id = v_c.id))
  returning id into v_id;

  insert into pronos.question_choices (org_id, question_id, label, position)
  select v_c.org_id, v_id, l, o::smallint from unnest(v_choices) with ordinality as u (l, o);

  perform platform_private.audit(v_c.org_id, 'pronos_add_question',
    jsonb_build_object('contest_id', v_c.id, 'question_id', v_id, 'kind', p_kind));
  return v_id;
end
$$;

comment on function pronos.add_question(uuid, text, text, timestamptz, smallint, text[]) is
  'Admin du CSE : ajoute une question libre (choix, oui/non, nombre, score hors catalogue). Verrouillage dans le futur, avant la clôture.';

-- « Qui se qualifie ? » sur un match à élimination directe dont l'affiche est connue :
-- les deux équipes comme réponses, clôture au coup d'envoi (et le suit).
create function pronos.add_qualifier_question(p_contest uuid, p_match_id uuid, p_points smallint default 3)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c     pronos.contests%rowtype := pronos_private.admin_contest(p_contest);
  v_m     pronos.matches%rowtype;
  v_home  pronos.teams%rowtype;
  v_away  pronos.teams%rowtype;
  v_id    uuid;
begin
  if v_c.status = 'termine' then
    raise exception 'Concours terminé.';
  end if;
  select * into v_m from pronos.matches m where m.id = p_match_id and m.competition_id = v_c.competition_id;
  if not found then
    raise exception 'Match introuvable.';
  end if;
  if not exists (select 1 from pronos.stages s where s.id = v_m.stage_id and s.knockout) then
    raise exception '« Qui se qualifie ? » est réservé aux matchs à élimination directe.';
  end if;
  if v_m.home_team_id is null or v_m.away_team_id is null then
    raise exception 'Affiche pas encore connue.';
  end if;
  if v_m.status <> 'prevu' or v_m.kickoff_at <= now() then
    raise exception 'Match déjà commencé ou pas programmé.';
  end if;
  if exists (select 1 from pronos.questions q where q.contest_id = v_c.id and q.about_match_id = v_m.id) then
    raise exception 'Cette question existe déjà pour ce match.';
  end if;
  if p_points is null or p_points not between 0 and 100 then
    raise exception 'Points invalides (0 à 100).';
  end if;
  select * into v_home from pronos.teams t where t.id = v_m.home_team_id;
  select * into v_away from pronos.teams t where t.id = v_m.away_team_id;

  insert into pronos.questions (org_id, contest_id, kind, label, locks_at, points, about_match_id, position)
  values (v_c.org_id, v_c.id, 'choix', 'Qui se qualifie : ' || v_home.name || ' – ' || v_away.name || ' ?',
          v_m.kickoff_at, p_points, v_m.id,
          coalesce((select q.position from pronos.questions q where q.contest_id = v_c.id and q.match_id = v_m.id),
                   (select coalesce(max(q.position), 0) + 1 from pronos.questions q where q.contest_id = v_c.id)))
  returning id into v_id;

  insert into pronos.question_choices (org_id, question_id, label, team_id, position) values
    (v_c.org_id, v_id, v_home.name, v_home.id, 1),
    (v_c.org_id, v_id, v_away.name, v_away.id, 2);

  perform platform_private.audit(v_c.org_id, 'pronos_add_question',
    jsonb_build_object('contest_id', v_c.id, 'question_id', v_id, 'kind', 'qualifier', 'match_id', v_m.id));
  return v_id;
end
$$;

comment on function pronos.add_qualifier_question(uuid, uuid, smallint) is
  'Admin du CSE : ajoute « Qui se qualifie ? » sur un match à élimination directe (affiche connue). Sans coefficient.';

-- Libellé, verrouillage, points d'une question libre ouverte et NON RÉVÉLÉE (null = inchangé).
create function pronos.update_question(
  p_question uuid,
  p_label    text default null,
  p_locks_at timestamptz default null,
  p_points   smallint default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q pronos.questions%rowtype := pronos_private.admin_question(p_question);
  v_c pronos.contests%rowtype;
begin
  select * into v_c from pronos.contests c where c.id = v_q.contest_id;
  if v_q.match_id is not null then
    raise exception 'Une question de match suit le catalogue : rien à modifier.';
  end if;
  if pronos_private.question_revealed(v_q.id) then
    raise exception 'Question déjà révélée : elle ne peut plus être modifiée.';
  end if;
  if v_q.status <> 'ouverte' then
    raise exception 'Question résolue ou annulée : elle ne peut plus être modifiée.';
  end if;
  if p_locks_at is not null then
    if v_q.about_match_id is not null then
      raise exception 'La clôture de cette question suit le coup d''envoi du match.';
    end if;
    perform pronos_private.check_locks_at(p_locks_at, v_c);
  end if;
  if p_label is not null and char_length(btrim(p_label)) not between 1 and 200 then
    raise exception 'Libellé invalide (1 à 200 caractères).';
  end if;
  if p_points not between 0 and 100 then
    raise exception 'Points invalides (0 à 100).';
  end if;

  update pronos.questions q
     set label = coalesce(btrim(p_label), q.label),
         locks_at = coalesce(p_locks_at, q.locks_at),
         points = coalesce(p_points, q.points)
   where q.id = v_q.id;

  perform platform_private.audit(v_c.org_id, 'pronos_update_question',
    jsonb_build_object('question_id', v_q.id, 'changes',
      jsonb_strip_nulls(jsonb_build_object('label', p_label, 'locks_at', p_locks_at, 'points', p_points)),
      'old_locks_at', v_q.locks_at));
end
$$;

comment on function pronos.update_question(uuid, text, timestamptz, smallint) is
  'Admin du CSE : modifie une question libre ouverte et non révélée. Une question révélée ne change plus (ni date ni points).';

-- Bonne réponse d'une question libre, une fois verrouillée. Rappeler la fonction corrige
-- la réponse (journalisée avec l'ancienne) ; le moteur recalcule.
create function pronos.resolve_question(
  p_question  uuid,
  p_home      smallint default null,
  p_away      smallint default null,
  p_choice_id uuid default null,
  p_number    numeric default null,
  p_bool      boolean default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q pronos.questions%rowtype := pronos_private.admin_question(p_question);
begin
  if v_q.match_id is not null then
    raise exception 'Le résultat d''un match vient du catalogue.';
  end if;
  if v_q.status = 'annulee' then
    raise exception 'Question annulée.';
  end if;
  if now() < v_q.locks_at then
    raise exception 'Question pas encore verrouillée : résolution impossible avant sa clôture.';
  end if;
  if (v_q.kind = 'score' and (p_home is null or p_away is null or num_nonnulls(p_choice_id, p_number, p_bool) > 0))
     or (v_q.kind = 'choix' and (p_choice_id is null or num_nonnulls(p_home, p_away, p_number, p_bool) > 0))
     or (v_q.kind = 'oui_non' and (p_bool is null or num_nonnulls(p_home, p_away, p_choice_id, p_number) > 0))
     or (v_q.kind = 'nombre' and (p_number is null or num_nonnulls(p_home, p_away, p_choice_id, p_bool) > 0)) then
    raise exception 'Réponse invalide.';
  end if;
  if p_home not between 0 and 200 or p_away not between 0 and 200
     or p_number = 'NaN' or p_number not between -1000000000 and 1000000000 then
    raise exception 'Réponse invalide.';
  end if;
  if p_choice_id is not null and not exists (
       select 1 from pronos.question_choices qc where qc.id = p_choice_id and qc.question_id = v_q.id) then
    raise exception 'Réponse invalide.';
  end if;

  update pronos.questions q
     set status = 'resolue',
         answer_home = p_home,
         answer_away = p_away,
         answer_choice_id = p_choice_id,
         answer_number = p_number,
         answer_bool = p_bool,
         resolved_at = now()
   where q.id = v_q.id;

  perform platform_private.audit(v_q.org_id, 'pronos_resolve_question',
    jsonb_build_object('question_id', v_q.id, 'correction', v_q.status = 'resolue',
      'answer', jsonb_strip_nulls(jsonb_build_object('home', p_home, 'away', p_away, 'choice_id', p_choice_id,
                                                     'number', p_number, 'bool', p_bool)),
      'previous', case when v_q.status = 'resolue' then jsonb_strip_nulls(jsonb_build_object(
                    'home', v_q.answer_home, 'away', v_q.answer_away, 'choice_id', v_q.answer_choice_id,
                    'number', v_q.answer_number, 'bool', v_q.answer_bool)) end));
end
$$;

comment on function pronos.resolve_question(uuid, smallint, smallint, uuid, numeric, boolean) is
  'Admin du CSE : bonne réponse d''une question libre, seulement une fois verrouillée. Rappeler = corriger (journalisé).';

-- Annuler (p_cancel = true) : la question ne compte plus. C'est aussi la façon de
-- retirer une rencontre du concours. Rétablir (false) : en brouillon seulement.
create function pronos.cancel_question(p_question uuid, p_cancel boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q pronos.questions%rowtype := pronos_private.admin_question(p_question);
  v_c pronos.contests%rowtype;
begin
  select * into v_c from pronos.contests c where c.id = v_q.contest_id;
  if coalesce(p_cancel, true) then
    if v_q.status = 'annulee' then
      return;
    end if;
    update pronos.questions q set status = 'annulee' where q.id = v_q.id;
  else
    if v_q.status <> 'annulee' then
      return;
    end if;
    if v_c.status <> 'brouillon' then
      raise exception 'Une question annulée ne se rétablit qu''en brouillon.';
    end if;
    update pronos.questions q set status = 'ouverte' where q.id = v_q.id;
  end if;
  perform platform_private.audit(v_c.org_id, 'pronos_cancel_question',
    jsonb_build_object('question_id', v_q.id, 'cancel', coalesce(p_cancel, true)));
end
$$;

comment on function pronos.cancel_question(uuid, boolean) is
  'Admin du CSE : annule une question (retire une rencontre), ou la rétablit tant que le concours est en brouillon.';

-- Supprimer une question libre sans aucun pronostic. Une rencontre s'annule.
create function pronos.delete_question(p_question uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_q pronos.questions%rowtype := pronos_private.admin_question(p_question);
begin
  if v_q.match_id is not null then
    raise exception 'Une rencontre se retire en l''annulant.';
  end if;
  if exists (select 1 from pronos.predictions pr where pr.question_id = v_q.id) then
    raise exception 'Des pronostics existent : annulez la question plutôt.';
  end if;
  delete from pronos.questions q where q.id = v_q.id;
  perform platform_private.audit(v_q.org_id, 'pronos_delete_question',
    jsonb_build_object('question_id', v_q.id, 'contest_id', v_q.contest_id, 'label', v_q.label));
end
$$;

comment on function pronos.delete_question(uuid) is
  'Admin du CSE : supprime une question libre sans pronostic.';

-- -----------------------------------------------------------------------------
-- 5. Participants : exclure, réintégrer (décision 3)
-- -----------------------------------------------------------------------------
create function pronos.set_participant_excluded(p_participant uuid, p_excluded boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := pronos_private.admin_org();
  v_p   pronos.participants%rowtype;
  v_c   pronos.contests%rowtype;
begin
  select * into v_p from pronos.participants p where p.id = p_participant and p.org_id = v_org;
  if not found then
    raise exception 'Participant introuvable.';
  end if;
  select * into v_c from pronos.contests c where c.id = v_p.contest_id for update;
  if v_c.status = 'termine' then
    raise exception 'Concours terminé.';
  end if;
  if v_p.user_id is null then
    raise exception 'Ancien participant : rien à modifier.';
  end if;
  if p_excluded is null then
    raise exception 'Choix invalide.';
  end if;
  update pronos.participants p
     set excluded_at = case when p_excluded then coalesce(p.excluded_at, now()) end
   where p.id = v_p.id
     and (p.excluded_at is null) = p_excluded;
  perform platform_private.audit(v_org, 'pronos_set_participant_excluded',
    jsonb_build_object('participant_id', v_p.id, 'contest_id', v_p.contest_id, 'excluded', p_excluded));
end
$$;

comment on function pronos.set_participant_excluded(uuid, boolean) is
  'Admin du CSE : exclut un participant (hors classement, saisie refusée) ou le réintègre (il retrouve ses points).';

-- -----------------------------------------------------------------------------
-- 6. Droits
-- -----------------------------------------------------------------------------
revoke execute on function
  pronos_private.matches_sync_qualifier_locks(),
  pronos_private.admin_org(),
  pronos_private.admin_contest(uuid),
  pronos_private.admin_question(uuid),
  pronos_private.add_match_questions(uuid),
  pronos_private.check_locks_at(timestamptz, pronos.contests),
  pronos.create_contest(text, text, uuid, timestamptz, timestamptz),
  pronos.sync_contest_matches(uuid),
  pronos.update_contest(uuid, text, timestamptz, timestamptz, smallint, smallint, smallint, jsonb, boolean),
  pronos.publish_rules(uuid, text),
  pronos.set_contest_status(uuid, text),
  pronos.add_question(uuid, text, text, timestamptz, smallint, text[]),
  pronos.add_qualifier_question(uuid, uuid, smallint),
  pronos.update_question(uuid, text, timestamptz, smallint),
  pronos.resolve_question(uuid, smallint, smallint, uuid, numeric, boolean),
  pronos.cancel_question(uuid, boolean),
  pronos.delete_question(uuid),
  pronos.set_participant_excluded(uuid, boolean)
from public, anon, authenticated, service_role;

-- Fonctions admin : appelables par un compte connecté, qui doit être admin de son CSE
-- (vérifié dans chaque fonction). Exceptions voulues à l'alerte advisor 0029, listées
-- nommément dans plan-p3.md et contrôlées par 60_pronos.test.sql.
grant execute on function
  pronos.create_contest(text, text, uuid, timestamptz, timestamptz),
  pronos.sync_contest_matches(uuid),
  pronos.update_contest(uuid, text, timestamptz, timestamptz, smallint, smallint, smallint, jsonb, boolean),
  pronos.publish_rules(uuid, text),
  pronos.set_contest_status(uuid, text),
  pronos.add_question(uuid, text, text, timestamptz, smallint, text[]),
  pronos.add_qualifier_question(uuid, uuid, smallint),
  pronos.update_question(uuid, text, timestamptz, smallint),
  pronos.resolve_question(uuid, smallint, smallint, uuid, numeric, boolean),
  pronos.cancel_question(uuid, boolean),
  pronos.delete_question(uuid),
  pronos.set_participant_excluded(uuid, boolean)
to authenticated;
