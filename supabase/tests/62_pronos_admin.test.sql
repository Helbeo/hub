-- =============================================================================
-- PRONOS P3 — Fonctions admin du concours : droits, création depuis le catalogue,
-- barème figé à l'ouverture, règlement versionné, statuts, questions libres,
-- « Qui se qualifie ? » (clôture qui suit le match), question révélée intouchable,
-- résolution après verrouillage seulement, annulation, suppression, exclusion et
-- réintégration, journal, isolation entre CSE.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- (Dans une transaction, now() est fixe : les dates passées ou futures sont posées
-- en postgres pour simuler le temps qui passe.)
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- Jeu d'essai (en postgres, sans RLS)
-- -----------------------------------------------------------------------------
insert into pronos.competitions (id, sport, name, season, starts_at, ends_at)
  values (tests.new_id('cup'), 'football', 'Coupe test', '2026', now() - interval '1 day', now() + interval '30 days');
insert into pronos.stages (id, competition_id, code, name, position, knockout) values
  (tests.new_id('groupes'), tests.id('cup'), 'groupes', 'Phase de groupes', 1, false),
  (tests.new_id('quart'),   tests.id('cup'), 'quart',   'Quarts de finale', 5, true);
insert into pronos.teams (id, sport, name) values
  (tests.new_id('fra'), 'football', 'France'), (tests.new_id('esp'), 'football', 'Espagne'),
  (tests.new_id('eng'), 'football', 'Angleterre'), (tests.new_id('ger'), 'football', 'Allemagne');
-- g1 : groupes, à venir ; g2 : annulé au catalogue ; k1 : quart, affiche connue, à venir ;
-- k2 : quart, affiche inconnue ; k3 : quart, commencé.
insert into pronos.matches (id, competition_id, stage_id, home_team_id, away_team_id, home_label, away_label, kickoff_at, status) values
  (tests.new_id('g1'), tests.id('cup'), tests.id('groupes'), tests.id('fra'), tests.id('esp'), null, null, now() + interval '1 day', 'prevu'),
  (tests.new_id('g2'), tests.id('cup'), tests.id('groupes'), tests.id('eng'), tests.id('ger'), null, null, now() + interval '2 days', 'annule'),
  (tests.new_id('k1'), tests.id('cup'), tests.id('quart'),   tests.id('fra'), tests.id('eng'), null, null, now() + interval '10 days', 'prevu'),
  (tests.new_id('k2'), tests.id('cup'), tests.id('quart'),   null, null, 'Vainqueur A', 'Vainqueur B', now() + interval '11 days', 'prevu'),
  (tests.new_id('k3'), tests.id('cup'), tests.id('quart'),   tests.id('esp'), tests.id('ger'), null, null, now() - interval '1 hour', 'en_cours');

-- Outil : exécute une requête avec les droits de l'appelant, « ok » ou « erreur : <message> ».
create function tests.try(p_sql text) returns text
language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

-- Garde l'identifiant d'une ligne créée par une fonction (en postgres).
create function tests.keep(p_key text, p_id uuid) returns void
language sql security definer as $$ insert into tests.ids (key, id) values (p_key, p_id) $$;

grant execute on all functions in schema tests to anon, authenticated;

-- =============================================================================
-- 1. Droits : qui peut appeler les fonctions admin
-- =============================================================================
select is(
  (select coalesce(array_agg(p.proname::text order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'pronos' and p.prosecdef and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  array['add_league_members', 'add_qualifier_question', 'add_question', 'cancel_question', 'create_contest',
        'create_league', 'delete_league', 'delete_question', 'league_standings', 'publish_rules', 'question_prediction_counts',
        'remove_league_member', 'rename_league', 'reset_league', 'resolve_question', 'save_prediction', 'set_contest_status',
        'set_match_kickoff', 'set_match_result', 'set_match_score', 'set_match_teams',
        'set_participant_excluded', 'sync_contest_matches', 'update_contest', 'update_question']::text[],
  'advisor 0029 : exceptions de pronos listées nommément (plan-p3.md, plan-p6.md, plan-p7.md, plan-p8.md), et aucune autre');
select is(
  (select coalesce(array_agg(p.proname::text order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'pronos_private' and p.proname in ('admin_org', 'admin_contest', 'admin_question',
          'add_match_questions', 'check_locks_at', 'matches_sync_qualifier_locks')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  '{}'::text[], 'aides internes de P3 : jamais appelables par un compte connecté');

select tests.login_anon();
select throws_ok($$select pronos.create_contest('quotidien', 'X', null, now() + interval '1 day')$$, '42501', null,
  'visiteur : create_contest non appelable');
select tests.logout();

select tests.login_as('a.m1');
select is(tests.try($$select pronos.create_contest('quotidien', 'X', null, now() + interval '1 day')$$),
  'erreur : Action réservée aux admins du CSE.', 'membre : pas de création de concours');
select tests.logout();

select tests.login_as('super');
select is(tests.try($$select pronos.create_contest('quotidien', 'X', null, now() + interval '1 day')$$),
  'erreur : Action réservée aux admins du CSE.', 'super-admin sans CSE : pas de fonction admin de CSE');
select tests.logout();

-- PRONOS pas activé pour B : refus, puis activé pour la suite.
select tests.login_as('b.admin');
select is(tests.try($$select pronos.create_contest('quotidien', 'X', null, now() + interval '1 day')$$),
  'erreur : Module indisponible.', 'admin B, PRONOS non actif : refus');
select tests.logout();
insert into platform.org_modules (org_id, module) values (tests.id('b.org'), 'pronos');

-- =============================================================================
-- 2. Création depuis le catalogue (décision 2 : toutes les rencontres)
-- =============================================================================
select tests.login_as('a.admin');
select is(tests.try($$select pronos.create_contest('autre', 'X')$$), 'erreur : Type de concours invalide.', 'type invalide');
select is(tests.try($$select pronos.create_contest('quotidien', '   ', null, now() + interval '1 day')$$),
  'erreur : Titre invalide (1 à 120 caractères).', 'titre vide');
select is(tests.try(format($$select pronos.create_contest('evenement', 'X', %L)$$, gen_random_uuid())),
  'erreur : Compétition introuvable.', 'compétition inconnue');
select is(tests.try(format($$select pronos.create_contest('quotidien', 'X', %L, now() + interval '1 day')$$, tests.id('cup'))),
  'erreur : Un concours quotidien n''est lié à aucune compétition.', 'quotidien lié à une compétition : refus');
select is(tests.try($$select pronos.create_contest('quotidien', 'X')$$), 'erreur : Date de clôture requise.', 'quotidien sans clôture');
select is(tests.try($$select pronos.create_contest('quotidien', 'X', null, now() - interval '1 day')$$),
  'erreur : La date de clôture doit être dans le futur.', 'clôture passée');
select is(tests.try($$select pronos.create_contest('quotidien', 'X', null, now() + interval '5 days', now() + interval '1 day')$$),
  'erreur : La date de résolution doit suivre la clôture.', 'résolution avant clôture');

select tests.keep('a.c', pronos.create_contest('evenement', 'Coupe du CSE A', tests.id('cup')));
select tests.keep('a.d', pronos.create_contest('quotidien', 'Quotidien A', null, now() + interval '20 days'));
select tests.logout();

select is((select status from pronos.contests where id = tests.id('a.c')), 'brouillon', 'concours créé en brouillon');
select is((select created_by from pronos.contests where id = tests.id('a.c')), tests.id('a.admin'), 'créateur enregistré');
select is((select closes_at from pronos.contests where id = tests.id('a.c')),
  (select ends_at from pronos.competitions where id = tests.id('cup')), 'clôture par défaut : fin de la compétition');
select is(
  (select array_agg(k.key order by q.position) from pronos.questions q join tests.ids k on k.id = q.match_id
    where q.contest_id = tests.id('a.c')),
  array['k3', 'g1', 'k1', 'k2'],
  'toutes les rencontres ajoutées, par ordre de coup d''envoi, sauf celle annulée au catalogue');
select is((select count(*)::int from platform.audit_log where action = 'pronos_create_contest' and org_id = tests.id('a.org')), 2,
  'création journalisée');
select is((select (details ->> 'match_questions')::int from platform.audit_log
            where action = 'pronos_create_contest' and details ->> 'contest_id' = tests.id('a.c')::text), 4,
  'journal : 4 rencontres ajoutées');

-- =============================================================================
-- 3. Barème (décision 1 : figé à l'ouverture), règlement, statuts
-- =============================================================================
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.update_contest(%L, p_points_exact => 5::smallint, p_points_outcome => 2::smallint,
                              p_points_goal_diff => 1::smallint, p_stage_multipliers => '{"quart": 2}', p_default_score_enabled => true)$$,
                           tests.id('a.c'))), 'ok', 'brouillon : barème modifiable');
select is(tests.try(format($$select pronos.update_contest(%L, p_stage_multipliers => '{"demi": 2}')$$, tests.id('a.c'))),
  'erreur : Coefficient pour une phase inconnue de la compétition.', 'coefficient sur une phase inconnue : refus');
select is(tests.try(format($$select pronos.update_contest(%L, p_stage_multipliers => '{"quart": 1.5}')$$, tests.id('a.c'))),
  'erreur : Coefficients invalides : entiers de 1 à 10.', 'coefficient non entier : refus');
select is(tests.try(format($$select pronos.update_contest(%L, p_points_exact => 101::smallint)$$, tests.id('a.c'))),
  'erreur : Points invalides (0 à 100).', 'points hors bornes : refus');

select is(tests.try(format($$select pronos.set_contest_status(%L, 'ouvert')$$, tests.id('a.c'))),
  'erreur : Publiez le règlement avant d''ouvrir le concours.', 'ouverture sans règlement : refus');
select is(pronos.publish_rules(tests.id('a.c'), 'Règlement v1'), 1, 'règlement : version 1');
select is(tests.try(format($$select pronos.publish_rules(%L, '  ')$$, tests.id('a.c'))),
  'erreur : Règlement vide ou trop long (50 000 caractères au plus).', 'règlement vide : refus');
select is(pronos.publish_rules(tests.id('a.d'), 'Règlement quotidien'), 1, 'règlement du quotidien : version 1');
select is(tests.try(format($$select pronos.set_contest_status(%L, 'ouvert')$$, tests.id('a.d'))),
  'erreur : Ajoutez au moins une question avant d''ouvrir le concours.', 'ouverture sans question : refus');
select is(tests.try(format($$select pronos.set_contest_status(%L, 'termine')$$, tests.id('a.c'))),
  'erreur : Changement de statut impossible.', 'brouillon → terminé : refus');
select is(tests.try(format($$select pronos.set_contest_status(%L, 'ouvert')$$, tests.id('a.c'))), 'ok', 'ouverture');

select is(tests.try(format($$select pronos.update_contest(%L, p_points_exact => 4::smallint)$$, tests.id('a.c'))),
  'erreur : Barème figé : le concours est ouvert.', 'ouvert : points figés');
select is(tests.try(format($$select pronos.update_contest(%L, p_default_score_enabled => false)$$, tests.id('a.c'))),
  'erreur : Barème figé : le concours est ouvert.', 'ouvert : option 1-1 figée');
select is(tests.try(format($$select pronos.update_contest(%L, p_title => 'Coupe du CSE A 2026')$$, tests.id('a.c'))),
  'ok', 'ouvert : titre modifiable');
select is(tests.try(format($$select pronos.set_contest_status(%L, 'brouillon')$$, tests.id('a.c'))),
  'erreur : Changement de statut impossible.', 'ouvert → brouillon : refus');
select is(pronos.publish_rules(tests.id('a.c'), 'Règlement v2'), 2, 'nouvelle version du règlement après ouverture : 2');
select tests.logout();

select is((select row(points_exact, points_outcome, points_goal_diff, stage_multipliers, default_score_enabled, title)::text
             from pronos.contests where id = tests.id('a.c')),
  row(5, 2, 1, '{"quart": 2}'::jsonb, true, 'Coupe du CSE A 2026')::text, 'barème du brouillon gardé, titre changé');

-- Synchronisation : une rencontre arrive au catalogue ; une rencontre annulée dans le concours n'est pas remise.
insert into pronos.matches (id, competition_id, stage_id, home_team_id, away_team_id, kickoff_at, status)
  values (tests.new_id('g3'), tests.id('cup'), tests.id('groupes'), tests.id('ger'), tests.id('fra'), now() + interval '3 days', 'prevu');
select tests.keep('a.c.g1', (select id from pronos.questions where contest_id = tests.id('a.c') and match_id = tests.id('g1')));
select tests.keep('a.c.k1', (select id from pronos.questions where contest_id = tests.id('a.c') and match_id = tests.id('k1')));
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.cancel_question(%L)$$, tests.id('a.c.g1'))), 'ok', 'retirer une rencontre = l''annuler');
select is(pronos.sync_contest_matches(tests.id('a.c')), 1, 'synchronisation : la nouvelle rencontre seulement');
select is(pronos.sync_contest_matches(tests.id('a.c')), 0, 'synchronisation rejouée : rien');
select is(tests.try(format($$select pronos.sync_contest_matches(%L)$$, tests.id('a.d'))),
  'erreur : Ce concours n''est lié à aucune compétition.', 'synchronisation d''un quotidien : refus');
select is(tests.try(format($$select pronos.cancel_question(%L, false)$$, tests.id('a.c.g1'))),
  'erreur : Une question annulée ne se rétablit qu''en brouillon.', 'concours ouvert : rencontre annulée non rétablie');
select tests.logout();
select is((select status from pronos.questions where id = tests.id('a.c.g1')), 'annulee', 'rencontre g1 restée annulée');

-- =============================================================================
-- 4. Questions libres
-- =============================================================================
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.add_question(%L, 'choix', 'Meilleur buteur ?', p_choices => array['Oui', 'Non', ' Oui'])$$, tests.id('a.c'))),
  'erreur : Une question à choix demande de 2 à 50 réponses distinctes (120 caractères au plus).', 'choix en double : refus');
select is(tests.try(format($$select pronos.add_question(%L, 'choix', 'Meilleur buteur ?', p_choices => array['Seul'])$$, tests.id('a.c'))),
  'erreur : Une question à choix demande de 2 à 50 réponses distinctes (120 caractères au plus).', 'un seul choix : refus');
select is(tests.try(format($$select pronos.add_question(%L, 'oui_non', 'Pluie ?', p_choices => array['A', 'B'])$$, tests.id('a.c'))),
  'erreur : Seules les questions à choix ont des réponses proposées.', 'oui/non avec des choix : refus');
select is(tests.try(format($$select pronos.add_question(%L, 'nombre', 'Buts ?', now() - interval '1 hour')$$, tests.id('a.c'))),
  'erreur : La date de verrouillage doit être dans le futur.', 'verrouillage passé : refus');
select is(tests.try(format($$select pronos.add_question(%L, 'nombre', 'Buts ?', now() + interval '60 days')$$, tests.id('a.c'))),
  'erreur : La question doit se verrouiller avant la clôture du concours.', 'verrouillage après la clôture : refus');
select is(tests.try(format($$select pronos.add_question(%L, 'pari', 'X ?')$$, tests.id('a.c'))),
  'erreur : Type de question invalide.', 'type de question invalide');
select tests.logout();

select tests.login_as('a.admin');
select tests.keep('a.qc', pronos.add_question(tests.id('a.c'), 'choix', 'Meilleur buteur ?', now() + interval '5 days',
                                              4::smallint, array['Joueur 1', 'Joueur 2', 'Joueur 3']));
select tests.keep('a.qn', pronos.add_question(tests.id('a.c'), 'nombre', 'Combien de buts ?', now() + interval '5 days'));
select tests.keep('a.qy', pronos.add_question(tests.id('a.c'), 'oui_non', 'Une prolongation ?', now() + interval '5 days'));
select tests.keep('a.qdel', pronos.add_question(tests.id('a.c'), 'oui_non', 'À supprimer ?', now() + interval '5 days'));
select tests.logout();
select is((select array_agg(label order by position) from pronos.question_choices where question_id = tests.id('a.qc')),
  array['Joueur 1', 'Joueur 2', 'Joueur 3'], 'choix créés dans l''ordre');
select is((select row(kind, points, locks_at = now() + interval '5 days', org_id = tests.id('a.org'))::text from pronos.questions where id = tests.id('a.qc')),
  row('choix', 4, true, true)::text, 'question à choix : type, points, verrouillage, CSE');
select is((select points from pronos.questions where id = tests.id('a.qn')), 3::smallint, 'points par défaut : 3');

-- =============================================================================
-- 5. « Qui se qualifie ? » : clôture liée au coup d'envoi
-- =============================================================================
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.add_qualifier_question(%L, %L)$$, tests.id('a.c'), tests.id('g1'))),
  'erreur : « Qui se qualifie ? » est réservé aux matchs à élimination directe.', 'match de groupe : refus');
select is(tests.try(format($$select pronos.add_qualifier_question(%L, %L)$$, tests.id('a.c'), tests.id('k2'))),
  'erreur : Affiche pas encore connue.', 'affiche inconnue : refus');
select is(tests.try(format($$select pronos.add_qualifier_question(%L, %L)$$, tests.id('a.c'), tests.id('k3'))),
  'erreur : Match déjà commencé ou pas programmé.', 'match commencé : refus');
select is(tests.try(format($$select pronos.add_qualifier_question(%L, %L)$$, tests.id('a.d'), tests.id('k1'))),
  'erreur : Match introuvable.', 'concours sans cette compétition : refus');
select tests.keep('a.qq', pronos.add_qualifier_question(tests.id('a.c'), tests.id('k1')));
select is(tests.try(format($$select pronos.add_qualifier_question(%L, %L)$$, tests.id('a.c'), tests.id('k1'))),
  'erreur : Cette question existe déjà pour ce match.', 'deux fois : refus');
select is(tests.try(format($$select pronos.update_question(%L, p_locks_at => now() + interval '3 days')$$, tests.id('a.qq'))),
  'erreur : La clôture de cette question suit le coup d''envoi du match.', 'clôture de « Qui se qualifie ? » non modifiable');
select tests.logout();

select is((select row(kind, label, points, locks_at = now() + interval '10 days', about_match_id = tests.id('k1'))::text
             from pronos.questions where id = tests.id('a.qq')),
  row('choix', 'Qui se qualifie : France – Angleterre ?', 3, true, true)::text,
  '« Qui se qualifie ? » : choix, libellé, 3 points, clôture au coup d''envoi');
select is((select array_agg(k.key order by qc.position) from pronos.question_choices qc join tests.ids k on k.id = qc.team_id
            where qc.question_id = tests.id('a.qq')), array['fra', 'eng'], 'les deux équipes comme réponses');
select is((select position from pronos.questions where id = tests.id('a.qq')),
  (select position from pronos.questions where id = tests.id('a.c.k1')), 'placée avec son match');

update pronos.matches set kickoff_at = now() + interval '12 days' where id = tests.id('k1');
select is((select locks_at from pronos.questions where id = tests.id('a.qq')), now() + interval '12 days',
  'match déplacé : la clôture suit');

-- Saisie : match reporté → close, revenu « prevu » → rouvre.
select tests.login_as('a.m1');
select is(tests.try(format($$select pronos.save_prediction(%L, p_choice_id => %L, p_accept_rules_version => 2)$$,
                           tests.id('a.qq'), (select id from pronos.question_choices where question_id = tests.id('a.qq') and position = 1))),
  'ok', 'membre : prono sur « Qui se qualifie ? »');
select tests.logout();
update pronos.matches set status = 'reporte' where id = tests.id('k1');
select is(pronos_private.question_closed(tests.id('a.qq')), true, 'match reporté : saisie close');
select is(pronos_private.question_revealed(tests.id('a.qq')), false, 'match reporté : contenu toujours masqué');
update pronos.matches set status = 'prevu' where id = tests.id('k1');
select is(pronos_private.question_closed(tests.id('a.qq')), false, 'match de nouveau prévu : saisie rouverte');

-- =============================================================================
-- 6. Modifier une question : jamais une question révélée (plan-p2.md, 2 bis)
-- =============================================================================
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.update_question(%L, p_label => 'Combien de buts au total ?', p_points => 5::smallint,
                                                          p_locks_at => now() + interval '6 days')$$, tests.id('a.qn'))),
  'ok', 'question non révélée : libellé, points, verrouillage modifiables');
select is(tests.try(format($$select pronos.update_question(%L, p_label => 'X')$$, tests.id('a.c.k1'))),
  'erreur : Une question de match suit le catalogue : rien à modifier.', 'question de match : rien à modifier');
select is(tests.try(format($$select pronos.update_question(%L, p_locks_at => now() + interval '90 days')$$, tests.id('a.qn'))),
  'erreur : La question doit se verrouiller avant la clôture du concours.', 'verrouillage après la clôture : refus');
select tests.logout();
select is((select row(label, points, locks_at = now() + interval '6 days')::text from pronos.questions where id = tests.id('a.qn')),
  row('Combien de buts au total ?', 5, true)::text, 'modifications enregistrées');

-- Question verrouillée (donc révélée) : plus rien ne bouge, surtout pas locks_at.
update pronos.questions set locks_at = now() - interval '1 minute' where id = tests.id('a.qy');
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.update_question(%L, p_locks_at => now() + interval '6 days')$$, tests.id('a.qy'))),
  'erreur : Question déjà révélée : elle ne peut plus être modifiée.', 'révélée : locks_at ne se déplace plus');
select is(tests.try(format($$select pronos.update_question(%L, p_points => 10::smallint)$$, tests.id('a.qy'))),
  'erreur : Question déjà révélée : elle ne peut plus être modifiée.', 'révélée : points figés');
select tests.logout();
select is((select locks_at from pronos.questions where id = tests.id('a.qy')), now() - interval '1 minute', 'locks_at inchangé');

-- =============================================================================
-- 7. Résoudre : seulement une fois verrouillée ; corriger est journalisé
-- =============================================================================
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.resolve_question(%L, p_number => 3)$$, tests.id('a.qn'))),
  'erreur : Question pas encore verrouillée : résolution impossible avant sa clôture.', 'non verrouillée : pas de résolution');
select is(tests.try(format($$select pronos.resolve_question(%L, p_home => 1::smallint, p_away => 0::smallint)$$, tests.id('a.c.k1'))),
  'erreur : Le résultat d''un match vient du catalogue.', 'question de match : résultat du catalogue');
select is(tests.try(format($$select pronos.resolve_question(%L, p_number => 3)$$, tests.id('a.qy'))),
  'erreur : Réponse invalide.', 'mauvais type de réponse : refus');
select tests.logout();

update pronos.questions set locks_at = now() - interval '1 minute' where id in (tests.id('a.qn'), tests.id('a.qc'));
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.resolve_question(%L, p_number => 'NaN')$$, tests.id('a.qn'))),
  'erreur : Réponse invalide.', 'NaN : refus');
select is(tests.try(format($$select pronos.resolve_question(%L, p_choice_id => %L)$$, tests.id('a.qc'),
                           (select id from pronos.question_choices where question_id = tests.id('a.qq') limit 1))),
  'erreur : Réponse invalide.', 'choix d''une autre question : refus');
select is(tests.try(format($$select pronos.resolve_question(%L, p_number => 3)$$, tests.id('a.qn'))), 'ok', 'résolution');
select is(tests.try(format($$select pronos.resolve_question(%L, p_number => 4)$$, tests.id('a.qn'))), 'ok', 'correction');
select is(tests.try(format($$select pronos.resolve_question(%L, p_bool => true)$$, tests.id('a.qy'))), 'ok', 'oui/non résolue');
select tests.logout();
select is((select row(status, answer_number, resolved_at is not null)::text from pronos.questions where id = tests.id('a.qn')),
  row('resolue', 4::numeric, true)::text, 'réponse corrigée enregistrée');
select is((select details -> 'previous' ->> 'number' from platform.audit_log
            where action = 'pronos_resolve_question' and (details ->> 'correction')::boolean),
  '3', 'correction journalisée avec l''ancienne réponse');
select is((select count(*)::int from pronos_private.recompute_queue where contest_id = tests.id('a.c')), 1,
  'résolution : concours mis en file de recalcul');

-- =============================================================================
-- 8. Annuler, rétablir (brouillon), supprimer
-- =============================================================================
select tests.login_as('a.admin');
select tests.keep('a.d.q', pronos.add_question(tests.id('a.d'), 'oui_non', 'Soleil ?', now() + interval '2 days'));
select is(tests.try(format($$select pronos.cancel_question(%L)$$, tests.id('a.d.q'))), 'ok', 'brouillon : annuler');
select is(tests.try(format($$select pronos.cancel_question(%L, false)$$, tests.id('a.d.q'))), 'ok', 'brouillon : rétablir');
select is(tests.try(format($$select pronos.cancel_question(%L)$$, tests.id('a.qc'))), 'ok', 'ouvert : annuler une question libre');
select is(tests.try(format($$select pronos.delete_question(%L)$$, tests.id('a.qq'))),
  'erreur : Des pronostics existent : annulez la question plutôt.', 'question avec pronostics : pas de suppression');
select is(tests.try(format($$select pronos.delete_question(%L)$$, tests.id('a.c.k1'))),
  'erreur : Une rencontre se retire en l''annulant.', 'rencontre : pas de suppression');
select is(tests.try(format($$select pronos.delete_question(%L)$$, tests.id('a.qdel'))), 'ok', 'question sans pronostic : supprimée');
select tests.logout();
select is((select status from pronos.questions where id = tests.id('a.d.q')), 'ouverte', 'question rétablie');
select is((select status from pronos.questions where id = tests.id('a.qc')), 'annulee', 'question annulée');
select is((select count(*)::int from pronos.questions where id = tests.id('a.qdel')), 0, 'question supprimée');

-- =============================================================================
-- 9. Exclure et réintégrer (décision 3)
-- =============================================================================
select tests.keep('p.a.m1', (select id from pronos.participants where contest_id = tests.id('a.c') and user_id = tests.id('a.m1')));
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.set_participant_excluded(%L, true)$$, tests.id('p.a.m1'))), 'ok', 'exclusion');
select tests.logout();
select tests.login_as('a.m1');
select is(tests.try(format($$select pronos.save_prediction(%L, 1::smallint, 0::smallint)$$, tests.id('a.c.k1'))),
  'erreur : Participation suspendue par l''organisateur.', 'exclu : saisie refusée');
select tests.logout();
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.set_participant_excluded(%L, false)$$, tests.id('p.a.m1'))), 'ok', 'réintégration');
select tests.logout();
select tests.login_as('a.m1');
select is(tests.try(format($$select pronos.save_prediction(%L, 1::smallint, 0::smallint)$$, tests.id('a.c.k1'))),
  'ok', 'réintégré : saisie de nouveau possible');
select tests.logout();
select is((select excluded_at from pronos.participants where id = tests.id('p.a.m1')), null, 'réintégré : plus d''exclusion');
select is((select count(*)::int from platform.audit_log where action = 'pronos_set_participant_excluded'), 2,
  'exclusion et réintégration journalisées');
select pronos_private.recompute_contest(tests.id('a.c'));
select is((select count(*)::int from pronos.standings where participant_id = tests.id('p.a.m1')), 1,
  'réintégré : de retour au classement');

-- Ancien participant (départ du CSE) : rien à modifier.
update pronos.participants set user_id = null where id = tests.id('p.a.m1');
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.set_participant_excluded(%L, true)$$, tests.id('p.a.m1'))),
  'erreur : Ancien participant : rien à modifier.', 'ancien participant : intouchable');
select tests.logout();

-- =============================================================================
-- 10. Isolation entre CSE : l'admin de B ne trouve rien de A
-- =============================================================================
select tests.login_as('b.admin');
select is(tests.try(format($$select pronos.update_contest(%L, p_title => 'Piraté')$$, tests.id('a.c'))),
  'erreur : Concours introuvable.', 'admin B : concours de A introuvable');
select is(tests.try(format($$select pronos.publish_rules(%L, 'Piraté')$$, tests.id('a.c'))),
  'erreur : Concours introuvable.', 'admin B : règlement de A non publiable');
select is(tests.try(format($$select pronos.add_question(%L, 'oui_non', 'Piraté ?', now() + interval '1 day')$$, tests.id('a.c'))),
  'erreur : Concours introuvable.', 'admin B : pas de question dans A');
select is(tests.try(format($$select pronos.resolve_question(%L, p_bool => false)$$, tests.id('a.qy'))),
  'erreur : Question introuvable.', 'admin B : question de A introuvable');
select is(tests.try(format($$select pronos.cancel_question(%L)$$, tests.id('a.c.k1'))),
  'erreur : Question introuvable.', 'admin B : pas d''annulation dans A');
select is(tests.try(format($$select pronos.set_participant_excluded(%L, true)$$, tests.id('p.a.m1'))),
  'erreur : Participant introuvable.', 'admin B : participant de A introuvable');
select is(tests.try(format($$select pronos.update_contest(%L, p_title => 'X')$$, gen_random_uuid())),
  'erreur : Concours introuvable.', 'identifiant inexistant : même message (aucune énumération)');
select tests.keep('b.c', pronos.create_contest('evenement', 'Coupe du CSE B', tests.id('cup')));
select is((select count(*)::int from pronos.contests where org_id = tests.id('a.org')), 0, 'admin B : aucun concours de A visible');
select tests.logout();
select is((select org_id from pronos.contests where id = tests.id('b.c')), tests.id('b.org'), 'concours de B dans le CSE B');
select is((select count(*)::int from pronos.questions where contest_id = tests.id('b.c') and org_id = tests.id('b.org')), 5,
  'questions de B dans le CSE B (5 rencontres)');
select is((select title from pronos.contests where id = tests.id('a.c')), 'Coupe du CSE A 2026', 'concours de A intact');

-- Suspension du module : plus aucune action admin.
update platform.org_modules set disabled_at = now() where org_id = tests.id('b.org') and module = 'pronos';
select tests.login_as('b.admin');
select is(tests.try(format($$select pronos.update_contest(%L, p_title => 'X')$$, tests.id('b.c'))),
  'erreur : Module indisponible.', 'PRONOS suspendu : plus d''action admin');
select tests.logout();

-- =============================================================================
-- 11. Concours terminé : plus rien ne change
-- =============================================================================
select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.set_contest_status(%L, 'termine')$$, tests.id('a.c'))), 'ok', 'fin du concours');
select is(tests.try(format($$select pronos.set_contest_status(%L, 'ouvert')$$, tests.id('a.c'))),
  'erreur : Changement de statut impossible.', 'terminé → ouvert : refus');
select is(tests.try(format($$select pronos.add_question(%L, 'oui_non', 'Encore ?', now() + interval '1 day')$$, tests.id('a.c'))),
  'erreur : Concours terminé.', 'terminé : pas de nouvelle question');
select is(tests.try(format($$select pronos.update_contest(%L, p_title => 'X')$$, tests.id('a.c'))),
  'erreur : Concours terminé.', 'terminé : pas de modification');
select is(tests.try(format($$select pronos.cancel_question(%L)$$, tests.id('a.qn'))),
  'erreur : Concours terminé.', 'terminé : pas d''annulation');
select tests.logout();
select is((select count(*)::int from platform.audit_log where action = 'pronos_set_contest_status' and org_id = tests.id('a.org')), 2,
  'ouverture et fin journalisées');

select * from finish();
rollback;
