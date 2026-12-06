-- =============================================================================
-- PRONOS P2 — Moteur de calcul des points et classement en cache.
-- Barème (exact, bon résultat, écart de buts sur une victoire seulement,
-- coefficients entiers), questions libres, non comptés, prono par défaut 1-1,
-- départage, idempotence et journal, file de recalcul, isolation.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- Jeu d'essai (en postgres, sans RLS)
-- -----------------------------------------------------------------------------
insert into platform.org_modules (org_id, module) values (tests.id('b.org'), 'pronos');

insert into pronos.competitions (id, sport, name, season, starts_at, ends_at)
  values (tests.new_id('cup'), 'football', 'Coupe test', '2026', now() - interval '10 days', now() + interval '30 days');
insert into pronos.stages (id, competition_id, code, name, position, knockout) values
  (tests.new_id('groupes'), tests.id('cup'), 'groupes', 'Phase de groupes', 1, false),
  (tests.new_id('finale'),  tests.id('cup'), 'finale',  'Finale',           9, true);
insert into pronos.teams (id, sport, name) values
  (tests.new_id('fra'), 'football', 'France'), (tests.new_id('esp'), 'football', 'Espagne'),
  (tests.new_id('eng'), 'football', 'Angleterre'), (tests.new_id('ger'), 'football', 'Allemagne');
insert into pronos.matches (id, competition_id, stage_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score) values
  (tests.new_id('m1'), tests.id('cup'), tests.id('groupes'), tests.id('fra'), tests.id('esp'), now() - interval '3 days', 'termine', 3, 2),
  (tests.new_id('m2'), tests.id('cup'), tests.id('finale'),  tests.id('fra'), tests.id('eng'), now() - interval '2 days', 'termine', 1, 1),
  (tests.new_id('m3'), tests.id('cup'), tests.id('groupes'), tests.id('esp'), tests.id('ger'), now() + interval '2 days', 'reporte', null, null),
  (tests.new_id('m4'), tests.id('cup'), tests.id('groupes'), tests.id('eng'), tests.id('ger'), now() + interval '1 day', 'prevu', null, null),
  (tests.new_id('m5'), tests.id('cup'), tests.id('groupes'), tests.id('ger'), tests.id('fra'), now() - interval '1 hour', 'en_cours', null, null);

-- Concours A : coefficient ×2 en finale, bonus d'écart 1, prono par défaut 1-1 activé.
-- Concours B : barème 3 / 3 / 0, sans coefficient ni défaut (départage).
insert into pronos.contests (id, org_id, kind, competition_id, title, status, closes_at, resolves_at,
                             points_exact, points_outcome, points_goal_diff, stage_multipliers, default_score_enabled) values
  (tests.new_id('a.c'), tests.id('a.org'), 'evenement', tests.id('cup'), 'Concours A', 'ouvert',
   now() + interval '30 days', now() + interval '31 days', 3, 1, 1, '{"finale": 2}', true),
  (tests.new_id('b.c'), tests.id('b.org'), 'evenement', tests.id('cup'), 'Concours B', 'ouvert',
   now() + interval '30 days', now() + interval '31 days', 3, 3, 0, '{}', false);

insert into pronos.questions (id, org_id, contest_id, kind, match_id, competition_id, label, locks_at, status, points) values
  (tests.new_id('a.q1'), tests.id('a.org'), tests.id('a.c'), 'score', tests.id('m1'), tests.id('cup'), null, null, 'ouverte', 3),
  (tests.new_id('a.q2'), tests.id('a.org'), tests.id('a.c'), 'score', tests.id('m2'), tests.id('cup'), null, null, 'ouverte', 3),
  (tests.new_id('a.q3'), tests.id('a.org'), tests.id('a.c'), 'score', tests.id('m3'), tests.id('cup'), null, null, 'ouverte', 3),
  (tests.new_id('a.q4'), tests.id('a.org'), tests.id('a.c'), 'score', tests.id('m4'), tests.id('cup'), null, null, 'ouverte', 3),
  (tests.new_id('a.q5'), tests.id('a.org'), tests.id('a.c'), 'score', tests.id('m5'), tests.id('cup'), null, null, 'ouverte', 3),
  (tests.new_id('a.qq'), tests.id('a.org'), tests.id('a.c'), 'choix',   null, null, 'Qui se qualifie ?', now() - interval '2 days', 'ouverte', 3),
  (tests.new_id('a.qn'), tests.id('a.org'), tests.id('a.c'), 'nombre',  null, null, 'Combien de buts ?',  now() - interval '2 days', 'ouverte', 3),
  (tests.new_id('a.qy'), tests.id('a.org'), tests.id('a.c'), 'oui_non', null, null, 'Prolongations ?',    now() - interval '2 days', 'ouverte', 3),
  (tests.new_id('a.qx'), tests.id('a.org'), tests.id('a.c'), 'oui_non', null, null, 'Annulée ?',          now() - interval '2 days', 'annulee', 3),
  (tests.new_id('b.q1'), tests.id('b.org'), tests.id('b.c'), 'score', tests.id('m1'), tests.id('cup'), null, null, 'ouverte', 3),
  (tests.new_id('b.q2'), tests.id('b.org'), tests.id('b.c'), 'score', tests.id('m2'), tests.id('cup'), null, null, 'ouverte', 3);

insert into pronos.question_choices (id, org_id, question_id, label, team_id) values
  (tests.new_id('a.qq.fra'), tests.id('a.org'), tests.id('a.qq'), 'France',     tests.id('fra')),
  (tests.new_id('a.qq.eng'), tests.id('a.org'), tests.id('a.qq'), 'Angleterre', tests.id('eng'));
-- Résolution des questions libres (en postgres ; les fonctions admin viendront en P3).
update pronos.questions set status = 'resolue', answer_choice_id = tests.id('a.qq.fra') where id = tests.id('a.qq');
update pronos.questions set status = 'resolue', answer_number = 10 where id = tests.id('a.qn');

insert into pronos.contest_rules (contest_id, org_id, version, body) values
  (tests.id('a.c'), tests.id('a.org'), 1, 'Règlement A'), (tests.id('b.c'), tests.id('b.org'), 1, 'Règlement B');

insert into pronos.participants (id, contest_id, org_id, user_id, joined_at) values
  (tests.new_id('p1'),  tests.id('a.c'), tests.id('a.org'), tests.id('a.m1'),    now() - interval '9 days'),
  (tests.new_id('p2'),  tests.id('a.c'), tests.id('a.org'), tests.id('a.m2'),    now() - interval '8 days'),
  (tests.new_id('p3'),  tests.id('a.c'), tests.id('a.org'), tests.id('a.admin'), now() - interval '7 days'),
  (tests.new_id('pb1'), tests.id('b.c'), tests.id('b.org'), tests.id('b.m1'),    now() - interval '9 days'),
  (tests.new_id('pb2'), tests.id('b.c'), tests.id('b.org'), tests.id('b.m2'),    now() - interval '8 days'),
  (tests.new_id('pb3'), tests.id('b.c'), tests.id('b.org'), tests.id('b.admin'), now() - interval '7 days');

-- Pronos (valeurs attendues en commentaire ; m1 = 3-2 groupes, m2 = 1-1 finale ×2).
insert into pronos.predictions (org_id, contest_id, question_id, participant_id, home_score, away_score, choice_id, number_value, bool_value)
select tests.id(o), tests.id(c), tests.id(q), tests.id(p), h, a, case when ch is null then null else tests.id(ch) end, n, b
  from (values
    -- p1 : 2-1 pour 3-2 = bon vainqueur, bon écart : 1 + 1 = 2 ; 1-1 en finale = exact 3 ×2 = 6 ;
    --      reporté = non compté ; « Qui se qualifie ? » France = 3 ; nombre 9 (écart 1, ex aequo) = 3 ;
    --      oui/non non résolue = non comptée ; question annulée = non comptée.
    ('a.org', 'a.c', 'a.q1', 'p1', 2, 1, null, null, null),
    ('a.org', 'a.c', 'a.q2', 'p1', 1, 1, null, null, null),
    ('a.org', 'a.c', 'a.q3', 'p1', 1, 0, null, null, null),
    ('a.org', 'a.c', 'a.qq', 'p1', null, null, 'a.qq.fra', null, null),
    ('a.org', 'a.c', 'a.qn', 'p1', null, null, null, 9, null),
    ('a.org', 'a.c', 'a.qy', 'p1', null, null, null, null, true),
    ('a.org', 'a.c', 'a.qx', 'p1', null, null, null, null, true),
    -- p2 : 3-2 exact = 3 ; 2-2 pour 1-1 = nul non exact : bon résultat seul, pas d'écart : 1 ×2 = 2 ;
    --      Angleterre = 0 ; nombre 11 (écart 1, ex aequo) = 3.
    ('a.org', 'a.c', 'a.q1', 'p2', 3, 2, null, null, null),
    ('a.org', 'a.c', 'a.q2', 'p2', 2, 2, null, null, null),
    ('a.org', 'a.c', 'a.qq', 'p2', null, null, 'a.qq.eng', null, null),
    ('a.org', 'a.c', 'a.qn', 'p2', null, null, null, 11, null),
    -- p3 : 0-1 pour 3-2 = 0 ; rien sur la finale (1-1 par défaut, exact ×2 = 6) ; nombre 20 = 0.
    ('a.org', 'a.c', 'a.q1', 'p3', 0, 1, null, null, null),
    ('a.org', 'a.c', 'a.qn', 'p3', null, null, null, 20, null),
    -- CSE B (3 / 3 / 0) : pb1 exact puis faux = 3 (1 exact) ; pb2 et pb3 bon résultat puis faux = 3 (0 exact),
    -- pb2 inscrit avant pb3.
    ('b.org', 'b.c', 'b.q1', 'pb1', 3, 2, null, null, null),
    ('b.org', 'b.c', 'b.q2', 'pb1', 0, 1, null, null, null),
    ('b.org', 'b.c', 'b.q1', 'pb2', 2, 1, null, null, null),
    ('b.org', 'b.c', 'b.q2', 'pb2', 1, 0, null, null, null),
    ('b.org', 'b.c', 'b.q1', 'pb3', 2, 0, null, null, null),
    ('b.org', 'b.c', 'b.q2', 'pb3', 0, 2, null, null, null)
  ) as v (o, c, q, p, h, a, ch, n, b);

create function tests.pts(p_question text, p_participant text) returns integer
language sql stable as $$
  select points::integer from pronos.predictions
   where question_id = tests.id(p_question) and participant_id = tests.id(p_participant)
$$;

create function tests.ranking(p_contest text) returns text[]
language sql stable as $$
  select coalesce(array_agg(k.key || ':' || s.points || ':' || s.rank order by s.rank, k.key), '{}')
    from pronos.standings s join tests.ids k on k.id = s.participant_id
   where s.contest_id = tests.id(p_contest)
$$;
grant execute on all functions in schema tests to anon, authenticated;

-- =============================================================================
-- 1. Barème d'une question de score (fonction pure)
-- =============================================================================
select is(pronos_private.score_match(3, 2, 3, 2, 3, 1, 1, 1), 3, 'score exact : points_exact');
select is(pronos_private.score_match(2, 1, 3, 2, 3, 1, 1, 1), 2, 'victoire, bon écart, score faux : bon résultat + écart');
select is(pronos_private.score_match(1, 0, 3, 0, 3, 1, 1, 1), 1, 'victoire, mauvais écart : bon résultat seul');
select is(pronos_private.score_match(1, 1, 2, 2, 3, 1, 1, 1), 1, 'nul non exact (1-1 pour 2-2) : bon résultat seul, jamais l''écart');
select is(pronos_private.score_match(0, 0, 0, 0, 3, 1, 1, 1), 3, 'nul exact : points_exact');
select is(pronos_private.score_match(0, 1, 3, 2, 3, 1, 1, 1), 0, 'mauvais résultat : 0');
select is(pronos_private.score_match(1, 2, 0, 1, 3, 1, 1, 1), 2, 'victoire de l''extérieur, bon écart : bonus aussi');
select is(pronos_private.score_match(1, 1, 1, 1, 3, 1, 1, 2), 6, 'coefficient ×2 sur un exact');
select is(pronos_private.score_match(2, 1, 3, 2, 3, 1, 1, 3), 6, 'coefficient ×3 sur bon résultat + écart');
select is(pronos_private.score_match(2, 1, null, null, 3, 1, 1, 1), null::integer, 'sans résultat officiel : non compté (null)');
select is(pronos_private.score_match(2, 1, 2, 1, 0, 0, 0, 1), 0, 'barème à 0 : 0');

-- =============================================================================
-- 2. Coefficients de phase : entiers uniquement
-- =============================================================================
select throws_ok(format($$update pronos.contests set stage_multipliers = '{"finale": 1.5}' where id = %L$$, tests.id('a.c')),
  '23514', null, 'coefficient décimal (×1,5) refusé');
select throws_ok(format($$update pronos.contests set stage_multipliers = '{"finale": 0}' where id = %L$$, tests.id('a.c')),
  '23514', null, 'coefficient 0 refusé');
select throws_ok(format($$update pronos.contests set stage_multipliers = '{"finale": "2"}' where id = %L$$, tests.id('a.c')),
  '23514', null, 'coefficient en texte refusé');
select throws_ok(format($$update pronos.contests set stage_multipliers = '{"finale": 11}' where id = %L$$, tests.id('a.c')),
  '23514', null, 'coefficient au-delà de 10 refusé');
select lives_ok(format($$update pronos.contests set stage_multipliers = '{"finale": 2, "groupes": 1}' where id = %L$$, tests.id('a.c')),
  'coefficients entiers acceptés');
update pronos.contests set stage_multipliers = '{"finale": 2}' where id = tests.id('a.c');
delete from pronos_private.recompute_queue;

-- =============================================================================
-- 3. Recalcul d'un concours
-- =============================================================================
select is((pronos_private.recompute_contest(tests.id('a.c')) ->> 'defaults')::int, 4,
  'prono par défaut 1-1 : 4 créés (finale pour p3 ; match en cours pour p1, p2, p3), aucun sur un match reporté ou à venir');
select is((select count(*)::int from pronos.predictions where is_default and question_id in (tests.id('a.q3'), tests.id('a.q4'))), 0,
  'aucun 1-1 par défaut sur un match reporté ou pas commencé');
select is((select home_score || '-' || away_score from pronos.predictions where question_id = tests.id('a.q2') and participant_id = tests.id('p3')),
  '1-1', 'p3 sans prono sur la finale : 1-1 enregistré pour lui');

select is(tests.pts('a.q1', 'p1'), 2, 'p1, 2-1 pour 3-2 : bon vainqueur et bon écart = 1 + 1');
select is(tests.pts('a.q2', 'p1'), 6, 'p1, 1-1 exact en finale : 3 ×2');
select is(tests.pts('a.q3', 'p1'), null::integer, 'p1, match reporté : non compté');
select is(tests.pts('a.qq', 'p1'), 3, 'p1, « Qui se qualifie ? » juste : 3, sans coefficient');
select is(tests.pts('a.qn', 'p1'), 3, 'p1, nombre le plus proche (ex aequo) : 3');
select is(tests.pts('a.qy', 'p1'), null::integer, 'p1, question libre non résolue : non comptée');
select is(tests.pts('a.qx', 'p1'), null::integer, 'p1, question annulée : non comptée');
select is(tests.pts('a.q5', 'p1'), null::integer, 'p1, match en cours sans résultat : non compté');
select is(tests.pts('a.q1', 'p2'), 3, 'p2, 3-2 exact : 3');
select is(tests.pts('a.q2', 'p2'), 2, 'p2, 2-2 pour 1-1 en finale : bon résultat seul (pas d''écart sur un nul) ×2');
select is(tests.pts('a.qq', 'p2'), 0, 'p2, « Qui se qualifie ? » faux : 0');
select is(tests.pts('a.qn', 'p2'), 3, 'p2, autre ex aequo le plus proche : 3 aussi');
select is(tests.pts('a.q1', 'p3'), 0, 'p3, mauvais résultat : 0');
select is(tests.pts('a.q2', 'p3'), 6, 'p3, 1-1 par défaut exact en finale : 6');
select is(tests.pts('a.qn', 'p3'), 0, 'p3, nombre pas le plus proche : 0');

select is(tests.ranking('a.c'), array['p1:14:1', 'p2:8:2', 'p3:6:3'], 'classement A : 14, 8, 6');
select is((select exact_count || '/' || outcome_count from pronos.standings where participant_id = tests.id('p1')), '1/1',
  'p1 : 1 score exact, 1 bon résultat');

-- Idempotence et journal.
select is(pronos_private.recompute_contest(tests.id('a.c')) - 'contest_id',
  '{"defaults": 0, "changed": 0, "ranked": 3}'::jsonb, 'second recalcul : rien ne change');
select is(tests.ranking('a.c'), array['p1:14:1', 'p2:8:2', 'p3:6:3'], 'second recalcul : même classement');
select is((select count(*)::int from platform.audit_log where action = 'pronos_recompute' and org_id = tests.id('a.org')), 2,
  'chaque recalcul est journalisé dans le CSE du concours');

-- Départage : points, puis scores exacts, puis bons résultats, puis date d'inscription.
select pronos_private.recompute_contest(tests.id('b.c'));
select is(tests.ranking('b.c'), array['pb1:3:1', 'pb2:3:2', 'pb3:3:3'],
  'départage B : à points égaux, plus de scores exacts devant, puis inscription la plus ancienne');

-- =============================================================================
-- 4. File de recalcul : correction d'un résultat, exclusion, anonymisation
-- =============================================================================
delete from pronos_private.recompute_queue;
update pronos.matches set home_score = 2, away_score = 1 where id = tests.id('m1');
select is((select array_agg(k.key order by k.key) from pronos_private.recompute_queue rq join tests.ids k on k.id = rq.contest_id),
  array['a.c', 'b.c'], 'résultat corrigé : les concours des deux CSE qui utilisent le match sont en file');
select is(pronos_private.process_recompute_queue(), 2, 'tâche pronos_recompute : 2 concours recalculés');
select is((select count(*)::int from pronos_private.recompute_queue), 0, 'file vidée');
select is(tests.pts('a.q1', 'p1'), 3, 'résultat corrigé (2-1) : p1 passe à exact');
select is(tests.pts('a.q1', 'p2'), 2, 'résultat corrigé (2-1) : p2 (3-2) passe à bon vainqueur + bon écart');
select is(tests.ranking('a.c'), array['p1:15:1', 'p2:7:2', 'p3:6:3'], 'classement A après correction : 15, 7, 6');

update pronos.participants set excluded_at = now() where id = tests.id('p3');
select pronos_private.process_recompute_queue();
select is(tests.ranking('a.c'), array['p1:15:1', 'p2:7:2'], 'participant exclu : hors classement');

select tests.login_as('a.admin');
select lives_ok($$select platform.remove_member(tests.id('a.m2'))$$, 'a.m2 quitte le CSE');
select tests.logout();
select pronos_private.process_recompute_queue();
select is(tests.ranking('a.c'), array['p1:15:1', 'p2:7:2'], 'ancien participant anonymisé : points et rang inchangés');

select is((select count(*)::int from cron.job where jobname = 'pronos_recompute' and schedule = '* * * * *'), 1,
  'tâche pg_cron pronos_recompute programmée chaque minute');

-- =============================================================================
-- 5. Droits et isolation du classement
-- =============================================================================
select tests.login_as('a.m1');
select is((select count(*)::int from pronos.standings where org_id = tests.id('a.org')), 2, 'membre A : lit le classement de son CSE');
select is((select count(*)::int from pronos.standings where org_id = tests.id('b.org')), 0, 'membre A : rien du classement de B');
select throws_ok($$update pronos.standings set points = 999$$, '42501', null, 'membre A : classement non modifiable');
select throws_ok(format($$select pronos_private.recompute_contest(%L)$$, tests.id('a.c')), '42501', null,
  'membre A : recalcul non appelable');
select throws_ok($$select pronos_private.process_recompute_queue()$$, '42501', null, 'membre A : file non appelable');
select throws_ok($$select count(*) from pronos_private.recompute_queue$$, '42501', null, 'membre A : file illisible');
select tests.logout();

select tests.login_as('a.admin');
select throws_ok(format($$select pronos_private.recompute_contest(%L)$$, tests.id('a.c')), '42501', null,
  'admin A : recalcul non appelable non plus');
select tests.logout();

select tests.login_as('b.m1');
select is((select count(*)::int from pronos.standings), 3, 'membre B : seulement le classement de B');
select tests.logout();

select tests.login_anon();
select throws_ok($$select count(*) from pronos.standings$$, '42501', null, 'visiteur : classement inaccessible');
select tests.logout();

update platform.org_modules set disabled_at = now() where org_id = tests.id('a.org') and module = 'pronos';
select tests.login_as('a.m1');
select is((select count(*)::int from pronos.standings), 0, 'PRONOS suspendu sur A : classement invisible');
select tests.logout();

-- Suppression d'un CSE dont un concours a des participants (migration 13) : les
-- adhésions supprimées anonymisent les participants, ce qui met en file un concours
-- supprimé dans la même opération ; rien ne doit bloquer.
select lives_ok($$delete from platform.organizations where id = tests.id('a.org')$$,
  'suppression d''un CSE avec participants : aucune erreur de la file de recalcul');
select is((select count(*)::int from pronos.contests where id = tests.id('a.c')), 0, 'son concours est supprimé');
select is((select count(*)::int from pronos_private.recompute_queue where contest_id = tests.id('a.c')), 0, 'et retiré de la file');

select * from finish();
rollback;
