-- =============================================================================
-- PRONOS P7 — Score d'un match du catalogue saisi par l'admin du CSE pour son
-- concours : droits, règles, priorité sur le score de l'Éditeur, retour au score
-- de l'Éditeur, isolation totale entre CSE (catalogue intact), journal.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

insert into platform.org_modules (org_id, module) values (tests.id('b.org'), 'pronos');

insert into pronos.competitions (id, sport, name, season, starts_at, ends_at)
  values (tests.new_id('cup'), 'football', 'Coupe test', '2026', now() - interval '5 days', now() + interval '30 days');
insert into pronos.stages (id, competition_id, code, name, position, knockout)
  values (tests.new_id('groupes'), tests.id('cup'), 'groupes', 'Phase de groupes', 1, false);
insert into pronos.teams (id, sport, name) values
  (tests.new_id('fra'), 'football', 'France'), (tests.new_id('esp'), 'football', 'Espagne');
-- fini : terminé 2-1 au catalogue ; passe : commencé, sans résultat de l'Éditeur ; futur : à venir.
insert into pronos.matches (id, competition_id, stage_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score) values
  (tests.new_id('fini'),  tests.id('cup'), tests.id('groupes'), tests.id('fra'), tests.id('esp'), now() - interval '2 days', 'termine', 2, 1),
  (tests.new_id('passe'), tests.id('cup'), tests.id('groupes'), tests.id('esp'), tests.id('fra'), now() - interval '1 hour', 'prevu', null, null),
  (tests.new_id('futur'), tests.id('cup'), tests.id('groupes'), tests.id('fra'), tests.id('esp'), now() + interval '2 days', 'prevu', null, null);

insert into pronos.contests (id, org_id, kind, competition_id, title, status, closes_at, resolves_at) values
  (tests.new_id('a.c'), tests.id('a.org'), 'evenement', tests.id('cup'), 'Concours A', 'ouvert', now() + interval '30 days', now() + interval '31 days'),
  (tests.new_id('b.c'), tests.id('b.org'), 'evenement', tests.id('cup'), 'Concours B', 'ouvert', now() + interval '30 days', now() + interval '31 days');
insert into pronos.questions (id, org_id, contest_id, kind, match_id, competition_id, label, locks_at, status) values
  (tests.new_id('a.fini'),  tests.id('a.org'), tests.id('a.c'), 'score', tests.id('fini'),  tests.id('cup'), null, null, 'ouverte'),
  (tests.new_id('a.passe'), tests.id('a.org'), tests.id('a.c'), 'score', tests.id('passe'), tests.id('cup'), null, null, 'ouverte'),
  (tests.new_id('a.futur'), tests.id('a.org'), tests.id('a.c'), 'score', tests.id('futur'), tests.id('cup'), null, null, 'ouverte'),
  (tests.new_id('a.libre'), tests.id('a.org'), tests.id('a.c'), 'score', null, null, 'Compta – Informatique', now() - interval '1 hour', 'ouverte'),
  (tests.new_id('b.fini'),  tests.id('b.org'), tests.id('b.c'), 'score', tests.id('fini'),  tests.id('cup'), null, null, 'ouverte'),
  (tests.new_id('b.passe'), tests.id('b.org'), tests.id('b.c'), 'score', tests.id('passe'), tests.id('cup'), null, null, 'ouverte');
insert into pronos.participants (id, contest_id, org_id, user_id) values
  (tests.new_id('a.p1'), tests.id('a.c'), tests.id('a.org'), tests.id('a.m1')),
  (tests.new_id('b.p1'), tests.id('b.c'), tests.id('b.org'), tests.id('b.m1'));
insert into pronos.predictions (org_id, contest_id, question_id, participant_id, home_score, away_score) values
  (tests.id('a.org'), tests.id('a.c'), tests.id('a.fini'),  tests.id('a.p1'), 2, 1),
  (tests.id('a.org'), tests.id('a.c'), tests.id('a.passe'), tests.id('a.p1'), 1, 0),
  (tests.id('b.org'), tests.id('b.c'), tests.id('b.fini'),  tests.id('b.p1'), 2, 1),
  (tests.id('b.org'), tests.id('b.c'), tests.id('b.passe'), tests.id('b.p1'), 1, 0);

create function tests.try(p_sql text) returns text
language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;
-- Points d'un prono (en postgres, après recalcul des deux concours).
create function tests.points(p_question text) returns smallint
language sql as $$ select points from pronos.predictions where question_id = tests.id(p_question) $$;
create function tests.recalculer() returns void
language sql as $$
  select pronos_private.recompute_contest(tests.id('a.c'));
  select pronos_private.recompute_contest(tests.id('b.c'));
$$;
grant execute on all functions in schema tests to anon, authenticated;

select tests.recalculer();
select is(tests.points('a.fini'), 3::smallint, 'départ : score de l''Éditeur (2-1) → 3 points en A');
select is(tests.points('a.passe'), null::smallint, 'départ : match commencé sans résultat → non compté');

-- =============================================================================
-- 1. Droits et règles
-- =============================================================================
select tests.login_anon();
select throws_ok(format($$select pronos.set_match_score(%L, 1::smallint, 0::smallint)$$, tests.id('a.passe')),
  '42501', null, 'visiteur : non appelable');
select tests.logout();
select tests.login_as('a.m1');
select is(tests.try(format($$select pronos.set_match_score(%L, 1::smallint, 0::smallint)$$, tests.id('a.passe'))),
  'erreur : Action réservée aux admins du CSE.', 'membre : refusé');
select tests.logout();
select tests.login_as('b.admin');
select is(tests.try(format($$select pronos.set_match_score(%L, 1::smallint, 0::smallint)$$, tests.id('a.passe'))),
  'erreur : Question introuvable.', 'admin d''un autre CSE : introuvable (aucune énumération)');
select tests.logout();
select tests.login_as('super');
select is(tests.try(format($$select pronos.set_match_score(%L, 1::smallint, 0::smallint)$$, tests.id('a.passe'))),
  'erreur : Action réservée aux admins du CSE.', 'super-admin sans CSE : refusé (il est Éditeur, pas admin du CSE)');
select tests.logout();

select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.set_match_score(%L, 1::smallint, 0::smallint)$$, tests.id('a.futur'))),
  'erreur : Le match n''a pas encore commencé : score impossible avant le coup d''envoi.', 'match à venir : refusé');
select is(tests.try(format($$select pronos.set_match_score(%L, 1::smallint, 0::smallint)$$, tests.id('a.libre'))),
  'erreur : Question sans match du catalogue : saisissez sa bonne réponse.', 'question libre : refusée (resolve_question)');
select is(tests.try(format($$select pronos.set_match_score(%L, 1::smallint, null)$$, tests.id('a.passe'))),
  'erreur : Score incomplet : il faut les deux équipes.', 'score à moitié : refusé');
select is(tests.try(format($$select pronos.set_match_score(%L, 201::smallint, 0::smallint)$$, tests.id('a.passe'))),
  'erreur : Score invalide.', 'score hors bornes : refusé');

-- =============================================================================
-- 2. Score du CSE : compte pour son concours seulement
-- =============================================================================
select is(tests.try(format($$select pronos.set_match_score(%L, 1::smallint, 0::smallint)$$, tests.id('a.passe'))),
  'ok', 'A saisit 1-0 sur le match commencé');
select is(tests.try(format($$select pronos.set_match_score(%L, 0::smallint, 0::smallint)$$, tests.id('a.fini'))),
  'ok', 'A corrige le match terminé : 0-0 pour son concours');
select tests.logout();
select tests.recalculer();
select is(tests.points('a.passe'), 3::smallint, 'A : 1-0 pronostiqué, 1-0 saisi par le CSE → 3 points');
select is(tests.points('a.fini'), 0::smallint, 'A : le score du CSE (0-0) prime sur celui de l''Éditeur (2-1)');
select is(tests.points('b.passe'), null::smallint, 'B : rien saisi → match toujours non compté (isolation)');
select is(tests.points('b.fini'), 3::smallint, 'B : garde le score de l''Éditeur (isolation)');
select is((select (status, home_score, away_score)::text from pronos.matches where id = tests.id('fini')),
  '(termine,2,1)', 'catalogue intact');
select ok(pronos_private.question_revealed(tests.id('a.passe')),
  'A : score saisi → pronos révélés');

-- L'Éditeur saisit ensuite 3-3 sur « passe » : A garde son score, B prend celui de l'Éditeur.
update pronos.matches set status = 'termine', home_score = 3, away_score = 3 where id = tests.id('passe');
select tests.recalculer();
select is(tests.points('a.passe'), 3::smallint, 'A : son score reste prioritaire sur celui saisi ensuite par l''Éditeur');
select is(tests.points('b.passe'), 0::smallint, 'B : score de l''Éditeur (3-3) → 0 point');

-- Retour au score de l'Éditeur.
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.set_match_score(%L, null, null)$$, tests.id('a.fini'))),
  'ok', 'A revient au score de l''Éditeur');
select tests.logout();
select tests.recalculer();
select is(tests.points('a.fini'), 3::smallint, 'A : de nouveau le score de l''Éditeur (2-1) → 3 points');
select is((select (status, answer_home, answer_away)::text from pronos.questions where id = tests.id('a.fini')),
  '(ouverte,,)', 'question de match : plus de score du CSE');

-- Question annulée : refusée.
update pronos.questions set status = 'annulee' where id = tests.id('a.passe');
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.set_match_score(%L, 2::smallint, 0::smallint)$$, tests.id('a.passe'))),
  'erreur : Question annulée.', 'question annulée : refusée');
select tests.logout();

-- =============================================================================
-- 3. Journal
-- =============================================================================
select is((select count(*)::int from platform.audit_log where action = 'pronos_set_match_score'), 3, 'journal : 3 saisies acceptées');
select is((select count(*)::int from platform.audit_log where action = 'pronos_set_match_score' and org_id is distinct from tests.id('a.org')),
  0, 'journal : au nom du CSE A');
select is((select details -> 'previous' ->> 'home' from platform.audit_log
            where action = 'pronos_set_match_score' and details ->> 'home' is null),
  '0', 'journal : le retour au score de l''Éditeur garde le score effacé');

select * from finish();
rollback;
