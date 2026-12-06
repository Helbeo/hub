-- =============================================================================
-- HUB — PRONOS P2 — Migration 10 : moteur de calcul des points et classement
-- -----------------------------------------------------------------------------
-- Plan et décisions : docs/phases/plan-p2.md.
--
-- Barème (décisions de Lucas, 05/12/2026) :
--   • question de score : exact = points_exact ; sinon bon résultat 1N2 =
--     points_outcome, + points_goal_diff si VICTOIRE avec le bon écart (jamais sur
--     un nul) ; sinon 0. Le tout × coefficient ENTIER de la phase (1 si absent).
--     Score officiel = temps réglementaire (P1).
--   • question libre (choix, oui/non, nombre) : questions.points si bonne réponse ;
--     « nombre » : tous les ex aequo les plus proches marquent. Aucun coefficient
--     (« Qui se qualifie ? » compris).
--   • non comptés (points null) : match sans résultat officiel, reporté ou annulé,
--     question annulée, question libre non résolue, question non révélée.
--   • prono par défaut 1-1 (option du concours) : créé pour les participants actifs
--     sans prono, une fois la question de match révélée (coup d'envoi effectif).
--
-- Classement en cache (pronos.standings) : points, scores exacts, bons résultats,
-- puis date d'inscription. Participants exclus : hors classement. Anciens
-- participants (user_id null) : gardent points et rang.
--
-- Recalcul : pronos_private.recompute_contest(concours) recalcule tout à partir de
-- zéro, n'écrit que les pronos qui changent, reconstruit le classement et journalise
-- (platform.audit_log, action pronos_recompute). Idempotent.
-- Déclenchement : triggers qui mettent le concours en file (résultat d'un match,
-- réponse ou statut d'une question, barème, exclusion) ; la tâche pg_cron
-- pronos_recompute (toutes les minutes) vide la file. Aucun recalcul pendant
-- l'écriture d'un résultat : les pics de trafic ne recalculent rien.
-- Vérifié par supabase/tests/61_pronos_points.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Coefficients de phase : entiers de 1 à 10 uniquement
-- -----------------------------------------------------------------------------
create function pronos_private.valid_stage_multipliers(p jsonb)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
     and coalesce((select bool_and(jsonb_typeof(e.value) = 'number'
                                   and e.value::text ~ '^[0-9]+$'
                                   and e.value::text::integer between 1 and 10)
                     from jsonb_each(p) as e), true)
$$;

comment on function pronos_private.valid_stage_multipliers(jsonb) is
  'Vrai si chaque coefficient de phase est un entier de 1 à 10 (décision P2 : entiers uniquement).';

alter table pronos.contests
  add constraint contests_stage_multipliers_integers check (pronos_private.valid_stage_multipliers(stage_multipliers));

-- -----------------------------------------------------------------------------
-- 2. Résultat du calcul sur chaque prono
-- -----------------------------------------------------------------------------
alter table pronos.predictions
  add column is_exact   boolean,
  add column is_outcome boolean;

comment on column pronos.predictions.is_exact is 'Score exact (questions de score), null si non compté.';
comment on column pronos.predictions.is_outcome is 'Bon résultat 1N2 sans score exact (questions de score), null si non compté.';

-- -----------------------------------------------------------------------------
-- 3. Barème d'une question de score (fonction pure)
-- -----------------------------------------------------------------------------
create function pronos_private.score_match(
  p_home integer, p_away integer, p_res_home integer, p_res_away integer,
  p_exact integer, p_outcome integer, p_goal_diff integer, p_multiplier integer)
returns integer
language sql
immutable
security definer
set search_path = ''
as $$
  select case
    when p_home is null or p_res_home is null then null
    when p_home = p_res_home and p_away = p_res_away then p_exact * p_multiplier
    when sign(p_home - p_away) = sign(p_res_home - p_res_away) then
      (p_outcome
       + case when p_res_home <> p_res_away and p_home - p_away = p_res_home - p_res_away
              then p_goal_diff else 0 end) * p_multiplier
    else 0
  end
$$;

comment on function pronos_private.score_match(integer, integer, integer, integer, integer, integer, integer, integer) is
  'Points d''un prono de score : exact ; sinon bon résultat (+ écart de buts sur une victoire seulement) ; × coefficient entier.';

-- -----------------------------------------------------------------------------
-- 4. Classement en cache
-- -----------------------------------------------------------------------------
create table pronos.standings (
  contest_id     uuid not null,
  org_id         uuid not null,
  participant_id uuid not null,
  points         integer not null,
  exact_count    integer not null,
  outcome_count  integer not null,
  rank           integer not null check (rank >= 1),
  computed_at    timestamptz not null default now(),
  primary key (contest_id, participant_id),
  foreign key (participant_id, contest_id) references pronos.participants (id, contest_id) on delete cascade,
  foreign key (contest_id, org_id) references pronos.contests (id, org_id) on delete cascade
);

create index standings_participant_idx on pronos.standings (participant_id, contest_id);
create index standings_contest_org_idx on pronos.standings (contest_id, org_id, rank);

comment on table pronos.standings is
  'Classement en cache d''un concours, écrit par le moteur seulement. Départage : points, scores exacts, bons résultats, date d''inscription.';

-- -----------------------------------------------------------------------------
-- 5. File de recalcul (interne)
-- -----------------------------------------------------------------------------
create table pronos_private.recompute_queue (
  contest_id uuid primary key references pronos.contests (id) on delete cascade,
  queued_at  timestamptz not null default now()
);

alter table pronos_private.recompute_queue enable row level security;

comment on table pronos_private.recompute_queue is
  'Concours à recalculer (tâche pg_cron pronos_recompute). Interne : aucun rôle de l''API.';

create function pronos_private.enqueue_contest(p_contest uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into pronos_private.recompute_queue (contest_id) values (p_contest)
  on conflict (contest_id) do nothing
$$;

-- Résultat ou statut d'un match du catalogue : tous les concours (de tous les CSE) qui l'utilisent.
create function pronos_private.matches_enqueue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into pronos_private.recompute_queue (contest_id)
  select distinct q.contest_id from pronos.questions q where q.match_id = new.id
  on conflict (contest_id) do nothing;
  return null;
end
$$;

create trigger matches_enqueue
  after update of status, home_score, away_score, kickoff_at on pronos.matches
  for each row execute function pronos_private.matches_enqueue();

create function pronos_private.contest_row_enqueue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- contests : sa propre ligne ; questions et participants : leur concours.
  perform pronos_private.enqueue_contest(
    case when tg_table_name = 'contests' then new.id else (to_jsonb(new) ->> 'contest_id')::uuid end);
  return null;
end
$$;

create trigger questions_enqueue
  after update of status, answer_home, answer_away, answer_choice_id, answer_number, answer_bool, points, revealed_at
  on pronos.questions
  for each row execute function pronos_private.contest_row_enqueue();

create trigger contests_enqueue
  after update of points_exact, points_outcome, points_goal_diff, stage_multipliers, default_score_enabled
  on pronos.contests
  for each row execute function pronos_private.contest_row_enqueue();

create trigger participants_enqueue
  after update of excluded_at, user_id on pronos.participants
  for each row execute function pronos_private.contest_row_enqueue();

-- -----------------------------------------------------------------------------
-- 6. Recalcul d'un concours (interne, idempotent, journalisé)
-- -----------------------------------------------------------------------------
create function pronos_private.recompute_contest(p_contest uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c        pronos.contests%rowtype;
  v_defaults integer := 0;
  v_changed  integer := 0;
  v_ranked   integer := 0;
  v_result   jsonb;
begin
  -- Verrou du concours : deux recalculs simultanés passent l'un après l'autre.
  select * into v_c from pronos.contests c where c.id = p_contest for update;
  if not found then
    return null;
  end if;

  -- 1. Prono par défaut 1-1 (option) : questions de match révélées, participants
  --    actifs (non exclus, non anonymisés) sans prono.
  if v_c.default_score_enabled then
    insert into pronos.predictions
      (org_id, contest_id, question_id, participant_id, home_score, away_score, is_default)
    select v_c.org_id, v_c.id, q.id, p.id, 1, 1, true
      from pronos.questions q
      join pronos.participants p on p.contest_id = q.contest_id
     where q.contest_id = v_c.id
       and q.match_id is not null
       and q.status <> 'annulee'
       and pronos_private.question_revealed(q.id)
       and p.excluded_at is null
       and p.user_id is not null
       and not exists (select 1 from pronos.predictions x where x.question_id = q.id and x.participant_id = p.id)
    on conflict (question_id, participant_id) do nothing;
    get diagnostics v_defaults = row_count;
  end if;

  -- 2. Points de chaque prono, recalculés à partir de zéro.
  with q as (
    select q.id, q.kind, q.status, q.points as q_points, q.match_id,
           pronos_private.question_revealed(q.id) as revealed,
           -- Résultat de référence d'une question de score : match terminé, sinon affiche libre résolue.
           case when q.match_id is not null then
                  case when m.status = 'termine' then m.home_score end
                when q.status = 'resolue' then q.answer_home end as res_home,
           case when q.match_id is not null then
                  case when m.status = 'termine' then m.away_score end
                when q.status = 'resolue' then q.answer_away end as res_away,
           case when q.match_id is not null
                then coalesce((v_c.stage_multipliers ->> s.code)::integer, 1) else 1 end as mult,
           q.answer_choice_id, q.answer_number, q.answer_bool
      from pronos.questions q
      left join pronos.matches m on m.id = q.match_id
      left join pronos.stages s on s.id = m.stage_id
     where q.contest_id = v_c.id
  ),
  closest as (
    select pr.question_id, min(abs(pr.number_value - q.answer_number)) as best
      from pronos.predictions pr join q on q.id = pr.question_id
     where q.kind = 'nombre' and q.answer_number is not null and pr.number_value is not null
     group by pr.question_id
  ),
  computed as (
    select pr.id,
           case
             when q.status = 'annulee' or not q.revealed then null
             when q.kind = 'score' then
               pronos_private.score_match(pr.home_score, pr.away_score, q.res_home, q.res_away,
                                          v_c.points_exact, v_c.points_outcome, v_c.points_goal_diff, q.mult)
             when q.status <> 'resolue' then null
             when q.kind = 'choix' and q.answer_choice_id is not null then
               case when pr.choice_id = q.answer_choice_id then q.q_points else 0 end
             when q.kind = 'oui_non' and q.answer_bool is not null then
               case when pr.bool_value = q.answer_bool then q.q_points else 0 end
             when q.kind = 'nombre' and q.answer_number is not null then
               case when abs(pr.number_value - q.answer_number) = cl.best then q.q_points else 0 end
           end as points,
           case when q.kind = 'score' and q.status <> 'annulee' and q.revealed and q.res_home is not null
                then pr.home_score = q.res_home and pr.away_score = q.res_away end as is_exact,
           case when q.kind = 'score' and q.status <> 'annulee' and q.revealed and q.res_home is not null
                then not (pr.home_score = q.res_home and pr.away_score = q.res_away)
                     and sign(pr.home_score - pr.away_score) = sign(q.res_home - q.res_away) end as is_outcome
      from pronos.predictions pr
      join q on q.id = pr.question_id
      left join closest cl on cl.question_id = pr.question_id
     where pr.contest_id = v_c.id
  )
  update pronos.predictions pr
     set points = c.points,
         is_exact = c.is_exact,
         is_outcome = c.is_outcome,
         scored_at = now()
    from computed c
   where pr.id = c.id
     and (pr.points is distinct from c.points
          or pr.is_exact is distinct from c.is_exact
          or pr.is_outcome is distinct from c.is_outcome);
  get diagnostics v_changed = row_count;

  -- 3. Classement reconstruit (participants non exclus).
  delete from pronos.standings st where st.contest_id = v_c.id;
  insert into pronos.standings (contest_id, org_id, participant_id, points, exact_count, outcome_count, rank)
  select v_c.id, v_c.org_id, t.id, t.points, t.exact_count, t.outcome_count,
         rank() over (order by t.points desc, t.exact_count desc, t.outcome_count desc, t.joined_at asc)
    from (select p.id, p.joined_at,
                 coalesce(sum(pr.points), 0)::integer as points,
                 count(*) filter (where pr.is_exact)::integer as exact_count,
                 count(*) filter (where pr.is_outcome)::integer as outcome_count
            from pronos.participants p
            left join pronos.predictions pr on pr.participant_id = p.id
           where p.contest_id = v_c.id and p.excluded_at is null
           group by p.id, p.joined_at) t;
  get diagnostics v_ranked = row_count;

  delete from pronos_private.recompute_queue rq where rq.contest_id = v_c.id;

  v_result := jsonb_build_object('contest_id', v_c.id, 'defaults', v_defaults,
                                 'changed', v_changed, 'ranked', v_ranked);
  perform platform_private.audit(v_c.org_id, 'pronos_recompute', v_result);
  return v_result;
end
$$;

comment on function pronos_private.recompute_contest(uuid) is
  'Recalcule les points d''un concours à partir de zéro (n''écrit que ce qui change), reconstruit le classement, journalise. Idempotent.';

-- Tâche pg_cron pronos_recompute : vide la file.
create function pronos_private.process_recompute_queue()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare r record; v_n integer := 0;
begin
  for r in select rq.contest_id from pronos_private.recompute_queue rq order by rq.queued_at loop
    perform pronos_private.recompute_contest(r.contest_id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end
$$;

comment on function pronos_private.process_recompute_queue() is
  'Tâche pronos_recompute : recalcule les concours en file. Interne.';

-- -----------------------------------------------------------------------------
-- 7. Droits et RLS
-- -----------------------------------------------------------------------------
revoke all on pronos.standings from public, anon, authenticated, service_role;
revoke all on pronos_private.recompute_queue from public, anon, authenticated, service_role;
revoke execute on function
  pronos_private.valid_stage_multipliers(jsonb),
  pronos_private.score_match(integer, integer, integer, integer, integer, integer, integer, integer),
  pronos_private.enqueue_contest(uuid),
  pronos_private.matches_enqueue(),
  pronos_private.contest_row_enqueue(),
  pronos_private.recompute_contest(uuid),
  pronos_private.process_recompute_queue()
from public, anon, authenticated, service_role;

grant select on pronos.standings to authenticated;

alter table pronos.standings enable row level security;

create policy standings_select on pronos.standings for select to authenticated
  using (pronos_private.in_my_org(org_id) or (select platform_private.is_platform_admin()));

-- -----------------------------------------------------------------------------
-- 8. Tâche planifiée
-- -----------------------------------------------------------------------------
select cron.schedule('pronos_recompute', '* * * * *', 'select pronos_private.process_recompute_queue()');
