-- =============================================================================
-- HUB — PRONOS P7 — Migration 16 : score d'un match du catalogue saisi par le CSE
-- -----------------------------------------------------------------------------
-- Plan et décisions : docs/phases/plan-p7.md.
--
-- Décision de Lucas (07/12/2026) : chaque admin de CSE a la main sur ses concours,
-- totalement isolés des autres CSE. Sur une compétition du catalogue, l'admin saisit
-- (ou corrige) le score de chaque match POUR SON CONCOURS ; le score de l'Éditeur
-- (P6), commun à tous, sert de valeur par défaut tant que le CSE n'a rien saisi.
--
-- Mise en œuvre, sans nouvelle table : la question de match du concours porte le score
-- du CSE (answer_home, answer_away, status = 'resolue'), comme une question de score
-- libre. Le moteur (P2) prend ce score s'il existe, sinon celui du match du catalogue
-- terminé. Revenir au score de l'Éditeur = effacer le score du CSE.
--
-- Règles :
--   • admin du CSE de la question, PRONOS actif, concours pas terminé (admin_question) ;
--   • seulement après le coup d'envoi (sinon la saisie serait close et les pronos
--     révélés avant l'heure) ; question pas annulée ;
--   • isolation : la question appartient au CSE de l'appelant ; le catalogue n'est
--     jamais modifié, les autres CSE ne voient aucun changement ;
--   • journal : platform.audit_log, action pronos_set_match_score, avec l'ancien score.
-- La file de recalcul suit seule (trigger questions_enqueue de P2).
-- Vérifié par supabase/tests/64_pronos_scores_cse.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Score d'un match pour le concours du CSE
-- -----------------------------------------------------------------------------
create function pronos.set_match_score(p_question uuid, p_home smallint, p_away smallint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q       pronos.questions%rowtype := pronos_private.admin_question(p_question);
  v_kickoff timestamptz;
begin
  if v_q.match_id is null then
    raise exception 'Question sans match du catalogue : saisissez sa bonne réponse.';
  end if;
  if v_q.status = 'annulee' then
    raise exception 'Question annulée.';
  end if;
  select m.kickoff_at into v_kickoff from pronos.matches m where m.id = v_q.match_id;
  if now() < v_kickoff then
    raise exception 'Le match n''a pas encore commencé : score impossible avant le coup d''envoi.';
  end if;
  if (p_home is null) <> (p_away is null) then
    raise exception 'Score incomplet : il faut les deux équipes.';
  end if;
  if p_home not between 0 and 200 or p_away not between 0 and 200 then
    raise exception 'Score invalide.';
  end if;

  update pronos.questions q
     set status = case when p_home is null then 'ouverte' else 'resolue' end,
         answer_home = p_home,
         answer_away = p_away,
         resolved_at = case when p_home is null then null else now() end
   where q.id = v_q.id;

  perform platform_private.audit(v_q.org_id, 'pronos_set_match_score', jsonb_build_object(
    'question_id', v_q.id, 'contest_id', v_q.contest_id, 'match_id', v_q.match_id,
    'home', p_home, 'away', p_away,
    'previous', case when v_q.status = 'resolue' then jsonb_build_object('home', v_q.answer_home, 'away', v_q.answer_away) end));
end
$$;

comment on function pronos.set_match_score(uuid, smallint, smallint) is
  'Admin du CSE : score d''un match du catalogue pour son concours (prime sur celui de l''Éditeur) ; null, null = revenir au score de l''Éditeur.';

-- -----------------------------------------------------------------------------
-- 2. Moteur de points (P2) : le score du CSE prime sur celui du catalogue
-- -----------------------------------------------------------------------------
-- Seul changement par rapport à la migration 10 : le résultat de référence d'une
-- question de match (res_home, res_away).
create or replace function pronos_private.recompute_contest(p_contest uuid)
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
           -- Résultat de référence d'une question de score : score saisi par le CSE (question résolue), sinon match du catalogue terminé.
           -- P7 : sur un match du catalogue, le score saisi par le CSE pour son concours
           -- (question « resolue ») prime sur celui de l'Éditeur.
           case when q.status = 'resolue' then q.answer_home
                when q.match_id is not null and m.status = 'termine' then m.home_score end as res_home,
           case when q.status = 'resolue' then q.answer_away
                when q.match_id is not null and m.status = 'termine' then m.away_score end as res_away,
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

-- -----------------------------------------------------------------------------
-- 3. Droits
-- -----------------------------------------------------------------------------
revoke execute on function pronos.set_match_score(uuid, smallint, smallint) from public, anon, authenticated, service_role;

-- Appelable par un compte connecté, qui doit être admin de son CSE (vérifié dedans).
-- Exception voulue à l'alerte advisor 0029, listée dans plan-p7.md et contrôlée par
-- 60_pronos.test.sql et 62_pronos_admin.test.sql.
grant execute on function pronos.set_match_score(uuid, smallint, smallint) to authenticated;
