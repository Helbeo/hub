-- =============================================================================
-- PRONOS P6 — Fonctions Éditeur du catalogue : réservées aux super-admins,
-- résultat et statut (règles, recalcul en file, correction), coup d'envoi (jamais
-- une fois passé ; reporté → prévu), affiche (compléter oui, changer non dès qu'un
-- prono ou une « Qui se qualifie ? » existe), journal.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- Jeu d'essai (en postgres, sans RLS)
-- -----------------------------------------------------------------------------
insert into pronos.competitions (id, sport, name, season, starts_at, ends_at)
  values (tests.new_id('cup'), 'football', 'Coupe test', '2026', now() - interval '5 days', now() + interval '30 days');
insert into pronos.stages (id, competition_id, code, name, position, knockout) values
  (tests.new_id('groupes'), tests.id('cup'), 'groupes', 'Phase de groupes', 1, false),
  (tests.new_id('finale'),  tests.id('cup'), 'finale',  'Finale',           9, true);
insert into pronos.teams (id, sport, name) values
  (tests.new_id('fra'), 'football', 'France'), (tests.new_id('esp'), 'football', 'Espagne'),
  (tests.new_id('eng'), 'football', 'Angleterre'), (tests.new_id('ger'), 'football', 'Allemagne');
insert into pronos.teams (id, sport, name) values (tests.new_id('xv'), 'rugby', 'Quinze test');
-- passe : commencé il y a 1 h, sans résultat ; futur : dans 2 jours ;
-- f1 : finale à affiche inconnue ; f2 : affiche connue, avec un prono (CSE b) ;
-- f3 : affiche connue, avec une « Qui se qualifie ? » (CSE a), sans prono.
insert into pronos.matches (id, competition_id, stage_id, home_team_id, away_team_id, home_label, away_label, kickoff_at, status) values
  (tests.new_id('passe'),  tests.id('cup'), tests.id('groupes'), tests.id('fra'), tests.id('esp'), null, null, now() - interval '1 hour', 'prevu'),
  (tests.new_id('futur'),  tests.id('cup'), tests.id('groupes'), tests.id('eng'), tests.id('ger'), null, null, now() + interval '2 days', 'prevu'),
  (tests.new_id('f1'),     tests.id('cup'), tests.id('finale'),  null, null, 'Vainqueur A', 'Vainqueur B', now() + interval '10 days', 'prevu'),
  (tests.new_id('f2'),     tests.id('cup'), tests.id('finale'),  tests.id('fra'), tests.id('eng'), null, null, now() + interval '11 days', 'prevu'),
  (tests.new_id('f3'),     tests.id('cup'), tests.id('finale'),  tests.id('esp'), tests.id('ger'), null, null, now() + interval '12 days', 'prevu');

insert into pronos.contests (id, org_id, kind, competition_id, title, status, closes_at, resolves_at) values
  (tests.new_id('a.c'), tests.id('a.org'), 'evenement', tests.id('cup'), 'Concours A', 'ouvert', now() + interval '30 days', now() + interval '31 days'),
  (tests.new_id('b.c'), tests.id('b.org'), 'evenement', tests.id('cup'), 'Concours B', 'ouvert', now() + interval '30 days', now() + interval '31 days');
insert into pronos.questions (id, org_id, contest_id, kind, match_id, competition_id, label, locks_at, status, points, about_match_id) values
  (tests.new_id('a.qp'), tests.id('a.org'), tests.id('a.c'), 'score', tests.id('passe'), tests.id('cup'), null, null, 'ouverte', 3, null),
  (tests.new_id('b.qp'), tests.id('b.org'), tests.id('b.c'), 'score', tests.id('passe'), tests.id('cup'), null, null, 'ouverte', 3, null),
  (tests.new_id('b.qf2'), tests.id('b.org'), tests.id('b.c'), 'score', tests.id('f2'), tests.id('cup'), null, null, 'ouverte', 3, null),
  (tests.new_id('a.qq3'), tests.id('a.org'), tests.id('a.c'), 'choix', null, null, 'Qui se qualifie ?', now() + interval '12 days', 'ouverte', 3, tests.id('f3'));
insert into pronos.participants (id, contest_id, org_id, user_id) values
  (tests.new_id('a.p1'), tests.id('a.c'), tests.id('a.org'), tests.id('a.m1')),
  (tests.new_id('b.p1'), tests.id('b.c'), tests.id('b.org'), tests.id('b.m1'));
insert into pronos.predictions (org_id, contest_id, question_id, participant_id, home_score, away_score) values
  (tests.id('a.org'), tests.id('a.c'), tests.id('a.qp'), tests.id('a.p1'), 2, 1),
  (tests.id('b.org'), tests.id('b.c'), tests.id('b.qp'), tests.id('b.p1'), 0, 0),
  (tests.id('b.org'), tests.id('b.c'), tests.id('b.qf2'), tests.id('b.p1'), 1, 0);

-- Outil : exécute une requête avec les droits de l'appelant, « ok » ou « erreur : <message> ».
create function tests.try(p_sql text) returns text
language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;
grant execute on all functions in schema tests to anon, authenticated;

-- =============================================================================
-- 1. Droits
-- =============================================================================
select is(
  (select coalesce(array_agg(p.proname::text order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'pronos_private' and p.proname in ('editor_check', 'editor_match')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  '{}'::text[], 'aides internes de P6 : jamais appelables par un compte connecté');

select tests.login_anon();
select throws_ok(format($$select pronos.set_match_result(%L, 'termine', 1::smallint, 0::smallint)$$, tests.id('passe')),
  '42501', null, 'visiteur : set_match_result non appelable');
select tests.logout();

-- Admin du CSE a (et membre) : refusés, rien ne change.
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.set_match_result(%L, 'termine', 1::smallint, 0::smallint)$$, tests.id('passe'))),
  'erreur : Action réservée à l''Éditeur.', 'admin du CSE : résultat refusé');
select is(tests.try(format($$select pronos.set_match_kickoff(%L, now() + interval '5 days')$$, tests.id('futur'))),
  'erreur : Action réservée à l''Éditeur.', 'admin du CSE : coup d''envoi refusé');
select is(tests.try(format($$select pronos.set_match_teams(%L, %L, %L)$$, tests.id('f1'), tests.id('fra'), tests.id('esp'))),
  'erreur : Action réservée à l''Éditeur.', 'admin du CSE : affiche refusée');
select tests.logout();
select tests.login_as('a.m1');
select is(tests.try(format($$select pronos.set_match_result(%L, 'termine', 1::smallint, 0::smallint)$$, tests.id('passe'))),
  'erreur : Action réservée à l''Éditeur.', 'membre : résultat refusé');
select tests.logout();
select is((select status from pronos.matches where id = tests.id('passe')), 'prevu', 'refus : match inchangé');
select is((select count(*)::int from platform.audit_log where action like 'pronos_set_match_%'), 0, 'refus : rien au journal');

-- =============================================================================
-- 2. Résultat et statut (super-admin, sans CSE)
-- =============================================================================
delete from pronos_private.recompute_queue;
select tests.new_id('nope');
select tests.login_as('super');
select is(tests.try(format($$select pronos.set_match_result(%L, 'termine', 1::smallint, 0::smallint)$$, tests.id('nope'))),
  'erreur : Match introuvable.', 'identifiant inconnu : introuvable');
select is(tests.try(format($$select pronos.set_match_result(%L, 'fini', null, null)$$, tests.id('passe'))),
  'erreur : Statut invalide.', 'statut inconnu refusé');
select is(tests.try(format($$select pronos.set_match_result(%L, 'termine', 1::smallint, null)$$, tests.id('passe'))),
  'erreur : Score incomplet : il faut les deux équipes.', 'score à moitié refusé');
select is(tests.try(format($$select pronos.set_match_result(%L, 'termine', 201::smallint, 0::smallint)$$, tests.id('passe'))),
  'erreur : Score invalide.', 'score hors bornes refusé');
select is(tests.try(format($$select pronos.set_match_result(%L, 'termine', null, null)$$, tests.id('passe'))),
  'erreur : Un match terminé a besoin de son score.', 'terminé sans score refusé');
select is(tests.try(format($$select pronos.set_match_result(%L, 'reporte', 1::smallint, 0::smallint)$$, tests.id('passe'))),
  'erreur : Pas de score pour un match prévu, reporté ou annulé.', 'reporté avec score refusé');
select is(tests.try(format($$select pronos.set_match_result(%L, 'termine', 1::smallint, 0::smallint)$$, tests.id('futur'))),
  'erreur : Le coup d''envoi n''est pas passé : le match ne peut pas être en cours ni terminé.',
  'terminer un match à venir : refusé (révélerait les pronos avant l''heure)');
select is(tests.try(format($$select pronos.set_match_result(%L, 'en_cours', null, null)$$, tests.id('futur'))),
  'erreur : Le coup d''envoi n''est pas passé : le match ne peut pas être en cours ni terminé.', 'en cours avant l''heure : refusé');

select is(tests.try(format($$select pronos.set_match_result(%L, 'en_cours', 1::smallint, 0::smallint)$$, tests.id('passe'))),
  'ok', 'en cours avec score provisoire');
select is(tests.try(format($$select pronos.set_match_result(%L, 'termine', 2::smallint, 1::smallint)$$, tests.id('passe'))),
  'ok', 'terminé 2-1');
select tests.logout();
select is((select (status, home_score, away_score)::text from pronos.matches where id = tests.id('passe')),
  '(termine,2,1)', 'match terminé 2-1');
select is((select array_agg(contest_id order by contest_id) from pronos_private.recompute_queue),
  (select array_agg(x order by x) from unnest(array[tests.id('a.c'), tests.id('b.c')]) x),
  'les concours des deux CSE qui ont ce match sont mis en file de recalcul');
select pronos_private.recompute_contest(tests.id('a.c'));
select is((select points from pronos.predictions where question_id = tests.id('a.qp')), 3::smallint,
  'recalcul : score exact 2-1 → 3 points');

-- Correction après coup : recalcul, et la révélation reste acquise.
delete from pronos_private.recompute_queue;
select tests.login_as('super');
select is(tests.try(format($$select pronos.set_match_result(%L, 'termine', 1::smallint, 1::smallint)$$, tests.id('passe'))),
  'ok', 'correction du score (1-1)');
select tests.logout();
select pronos_private.recompute_contest(tests.id('a.c'));
select is((select points from pronos.predictions where question_id = tests.id('a.qp')), 0::smallint,
  'correction : 2-1 pronostiqué, 1-1 officiel → 0 point');
select tests.login_as('super');
select is(tests.try(format($$select pronos.set_match_result(%L, 'reporte', null, null)$$, tests.id('passe'))),
  'ok', 'match commencé puis reporté (arrêté)');
select tests.logout();
select ok((select revealed_at is not null from pronos.questions where id = tests.id('a.qp')),
  'reporté après le coup d''envoi : les pronos restent révélés');
select tests.login_as('a.m1');
select is(tests.try(format($$select pronos.save_prediction(%L, 3::smallint, 3::smallint)$$, tests.id('a.qp'))),
  'erreur : Pronostics clos pour cette question.', 'reporté après le coup d''envoi : la saisie reste fermée');
select tests.logout();

-- Affiche incomplète : ni en cours ni terminé.
update pronos.matches set kickoff_at = now() - interval '1 minute' where id = tests.id('f1');
select tests.login_as('super');
select is(tests.try(format($$select pronos.set_match_result(%L, 'termine', 1::smallint, 0::smallint)$$, tests.id('f1'))),
  'erreur : Affiche incomplète : renseignez d''abord les deux équipes.', 'affiche inconnue : pas de résultat');
select tests.logout();
update pronos.matches set kickoff_at = now() + interval '10 days' where id = tests.id('f1');

-- =============================================================================
-- 3. Coup d'envoi
-- =============================================================================
select tests.login_as('super');
select is(tests.try(format($$select pronos.set_match_kickoff(%L, now() + interval '5 days')$$, tests.id('passe'))),
  'erreur : Coup d''envoi passé : les pronos restent verrouillés, la date ne change plus.', 'coup d''envoi passé : date figée');
select is(tests.try(format($$select pronos.set_match_kickoff(%L, now() - interval '1 day')$$, tests.id('futur'))),
  'erreur : Le nouveau coup d''envoi doit être dans le futur.', 'nouvelle date passée refusée');
select is(tests.try(format($$select pronos.set_match_result(%L, 'reporte', null, null)$$, tests.id('futur'))),
  'ok', 'match à venir reporté');
select is(tests.try(format($$select pronos.set_match_kickoff(%L, now() + interval '5 days')$$, tests.id('futur'))),
  'ok', 'nouvelle date');
select is(tests.try(format($$select pronos.set_match_result(%L, 'annule', null, null)$$, tests.id('f1'))),
  'ok', 'match annulé');
select is(tests.try(format($$select pronos.set_match_kickoff(%L, now() + interval '9 days')$$, tests.id('f1'))),
  'erreur : Match annulé : rétablissez-le d''abord (statut « prévu »).', 'match annulé : date refusée');
select is(tests.try(format($$select pronos.set_match_result(%L, 'prevu', null, null)$$, tests.id('f1'))),
  'ok', 'match rétabli');
-- « Qui se qualifie ? » suit le coup d'envoi de son match (trigger de P3).
select is(tests.try(format($$select pronos.set_match_kickoff(%L, now() + interval '13 days')$$, tests.id('f3'))),
  'ok', 'finale f3 déplacée');
select tests.logout();
select is((select (status, kickoff_at = now() + interval '5 days')::text from pronos.matches where id = tests.id('futur')),
  '(prevu,t)', 'reporté puis redaté : redevient prévu à la nouvelle date');
select ok((select locks_at = now() + interval '13 days' from pronos.questions where id = tests.id('a.qq3')),
  '« Qui se qualifie ? » : sa clôture suit le nouveau coup d''envoi');

-- =============================================================================
-- 4. Affiche
-- =============================================================================
select tests.login_as('super');
select is(tests.try(format($$select pronos.set_match_teams(%L, %L, %L)$$, tests.id('f1'), tests.id('fra'), tests.id('fra'))),
  'erreur : Choisissez deux équipes différentes.', 'même équipe deux fois refusée');
select is(tests.try(format($$select pronos.set_match_teams(%L, %L, %L)$$, tests.id('f1'), tests.id('fra'), tests.id('xv'))),
  'erreur : Équipe introuvable.', 'équipe d''un autre sport refusée');
select is(tests.try(format($$select pronos.set_match_teams(%L, %L, null)$$, tests.id('f1'), tests.id('fra'))),
  'ok', 'affiche complétée d''un côté');
select is(tests.try(format($$select pronos.set_match_teams(%L, %L, %L)$$, tests.id('f1'), tests.id('esp'), tests.id('eng'))),
  'ok', 'affiche corrigée (aucun prono, aucune « Qui se qualifie ? »)');
select is(tests.try(format($$select pronos.set_match_teams(%L, %L, %L)$$, tests.id('f2'), tests.id('fra'), tests.id('ger'))),
  'erreur : Affiche figée : des pronos existent déjà sur ce match.', 'prono dans un autre CSE : affiche figée');
select is(tests.try(format($$select pronos.set_match_teams(%L, %L, %L)$$, tests.id('f3'), tests.id('esp'), tests.id('fra'))),
  'erreur : Affiche figée : une question « Qui se qualifie ? » porte sur ce match.', '« Qui se qualifie ? » : affiche figée');
select is(tests.try(format($$select pronos.set_match_teams(%L, %L, %L)$$, tests.id('passe'), tests.id('eng'), tests.id('ger'))),
  'erreur : Coup d''envoi passé ou match annulé : l''affiche ne change plus.', 'coup d''envoi passé : affiche figée');
select tests.logout();
select is((select (home_team_id = tests.id('esp') and away_team_id = tests.id('eng'))::text from pronos.matches where id = tests.id('f1')),
  'true', 'affiche de f1 : Espagne – Angleterre');

-- =============================================================================
-- 5. Journal (sans CSE : action plateforme)
-- =============================================================================
select is((select count(*)::int from platform.audit_log where action = 'pronos_set_match_result'), 7,
  'journal : chaque résultat ou statut accepté');
select is((select count(*)::int from platform.audit_log where action = 'pronos_set_match_kickoff'), 2, 'journal : coups d''envoi');
select is((select count(*)::int from platform.audit_log where action = 'pronos_set_match_teams'), 2, 'journal : affiches');
select is((select count(*)::int from platform.audit_log where action like 'pronos_set_match_%' and (org_id is not null or actor_id is distinct from tests.id('super'))),
  0, 'journal : sans CSE, au nom du super-admin');
select is((select details -> 'before' ->> 'home_score' from platform.audit_log
            where action = 'pronos_set_match_result' and details ->> 'home_score' = '1' and details ->> 'away_score' = '1'),
  '2', 'journal : la correction garde l''ancien score');

select * from finish();
rollback;
