-- =============================================================================
-- JARGO J2 — Migration 17 : résumé du CSE (jargo.get_summary) et badges.
-- Agrégats du jour et de la veille limités au CSE de l'appelant, mot de la veille,
-- position du joueur, badges calculés ; jamais la solution du jour, jamais un mot
-- essayé ; fonctions internes non appelables ; module suspendu ; départ d'un membre.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- Jeu d'essai (en postgres, sans RLS)
-- -----------------------------------------------------------------------------
insert into platform.org_modules (org_id, module) values (tests.id('a.org'), 'jargo'), (tests.id('b.org'), 'jargo');

-- Deux membres de plus sur A (pour les badges « mieux que » : au moins 3 autres joueurs).
insert into auth.users (id, email) values (tests.new_id('a.m3'), 'm3@a.test'), (tests.new_id('a.m4'), 'm4@a.test');
insert into platform.memberships (user_id, org_id, role, display_name, last_seen_at) values
  (tests.id('a.m3'), tests.id('a.org'), 'member', 'Membre 3 a', now()),
  (tests.id('a.m4'), tests.id('a.org'), 'member', 'Membre 4 a', now());

-- Mot du jour de A : SALLE ; mot d'hier : ARBRE. Mot du jour de B : TABLE.
insert into jargo_private.puzzles (id, org_id, day, solution) values
  (tests.new_id('a.today'), tests.id('a.org'), jargo_private.current_day(),     'SALLE'),
  (tests.new_id('a.hier'),  tests.id('a.org'), jargo_private.current_day() - 1, 'ARBRE'),
  (tests.new_id('b.today'), tests.id('b.org'), jargo_private.current_day(),     'TABLE');

-- Hier sur A : m3 trouve le premier (3 essais), m1 en 2, m2 en 6, admin perd, m4 ne finit pas.
insert into jargo.games (org_id, puzzle_id, day, user_id, status, attempts, finished_at) values
  (tests.id('a.org'), tests.id('a.hier'), jargo_private.current_day() - 1, tests.id('a.m3'),    'gagnee', 3, now() - interval '30 hours'),
  (tests.id('a.org'), tests.id('a.hier'), jargo_private.current_day() - 1, tests.id('a.m1'),    'gagnee', 2, now() - interval '29 hours'),
  (tests.id('a.org'), tests.id('a.hier'), jargo_private.current_day() - 1, tests.id('a.m2'),    'gagnee', 6, now() - interval '28 hours'),
  (tests.id('a.org'), tests.id('a.hier'), jargo_private.current_day() - 1, tests.id('a.admin'), 'perdue', 6, now() - interval '27 hours'),
  (tests.id('a.org'), tests.id('a.hier'), jargo_private.current_day() - 1, tests.id('a.m4'),    'en_cours', 2, null);
-- Aujourd'hui sur B : b.m1 a trouvé en 4 (ne doit jamais compter pour A).
insert into jargo.games (org_id, puzzle_id, day, user_id, status, attempts, finished_at) values
  (tests.id('b.org'), tests.id('b.today'), jargo_private.current_day(), tests.id('b.m1'), 'gagnee', 4, now());

create function tests.resume() returns jsonb
language plpgsql as $$
begin
  return jargo.get_summary();
exception when others then
  return jsonb_build_object('erreur', sqlerrm);
end $$;

-- Badges de l'appelant : « code×nombre », triés.
create function tests.badges() returns text
language sql as $$
  select coalesce(string_agg((b ->> 'code') || '×' || (b ->> 'count'), ' ' order by b ->> 'code'), '')
    from jsonb_array_elements(jargo.get_summary() -> 'badges') b
$$;

grant execute on all functions in schema tests to anon, authenticated;

-- =============================================================================
-- 1. Droits : seule get_summary est appelable ; internes fermées
-- =============================================================================
select function_privs_are('jargo', 'get_summary', array[]::text[], 'anon', array[]::text[], 'anon : get_summary interdite');
select function_privs_are('jargo', 'get_summary', array[]::text[], 'authenticated', array['EXECUTE'], 'authenticated : get_summary');
select function_privs_are('jargo', 'get_summary', array[]::text[], 'service_role', array[]::text[], 'service_role : get_summary interdite');

select tests.login_as('a.m1');
select throws_ok(format($$select jargo_private.day_summary(%L, jargo_private.current_day(), %L)$$, tests.id('b.org'), tests.id('b.m1')),
  '42501', null, 'day_summary : non appelable (agrégats d''un autre CSE)');
select throws_ok(format($$select jargo_private.badges(%L, %L)$$, tests.id('a.org'), tests.id('a.m3')),
  '42501', null, 'badges : non appelable (badges d''un autre joueur)');
select throws_ok($$select jargo_private.score('gagnee', 1::smallint)$$, '42501', null, 'score : non appelable');
select tests.logout();

select tests.login_anon();
select throws_ok($$select jargo.get_summary()$$, '42501', null, 'visiteur : get_summary refusée');
select tests.logout();

-- =============================================================================
-- 2. Avant de jouer : agrégats du CSE, mot de la veille, aucune solution du jour
-- =============================================================================
select tests.login_as('a.m2');
select is(tests.resume() -> 'today' ->> 'players', '0', 'A, aujourd''hui : aucun joueur (la partie de B ne compte pas)');
select is(tests.resume() -> 'today' -> 'me', 'null'::jsonb, 'partie du jour pas commencée : pas de position');
select is(tests.resume() -> 'yesterday' ->> 'solution', 'ARBRE', 'mot de la veille');
select is(tests.resume() -> 'yesterday' ->> 'players', '5', 'veille : 5 joueurs (partie non finie comprise)');
select is(tests.resume() -> 'yesterday' ->> 'finished', '4', 'veille : 4 parties terminées');
select is(tests.resume() -> 'yesterday' ->> 'found', '3', 'veille : 3 ont trouvé');
select is(tests.resume() -> 'yesterday' ->> 'lost', '1', 'veille : 1 n''a pas trouvé');
select is(tests.resume() -> 'yesterday' -> 'distribution', '[0, 1, 1, 0, 0, 1]'::jsonb, 'veille : répartition 1 à 6 essais');
select is(tests.resume() -> 'yesterday' -> 'me', '{"rank": 3, "others": 3, "better_than": 33}'::jsonb,
  'veille, a.m2 (6 essais) : 3e à trouver, mieux que 33 % (bat seulement la défaite)');
select is(tests.badges(), 'dernier_coup×1', 'a.m2 : trouvé au dernier coup');

select is(jargo.submit_guess('TABLE') ->> 'status', 'en_cours', 'a.m2 commence sa partie du jour');
select is(tests.resume() -> 'today' ->> 'players', '1', 'aujourd''hui : 1 joueur');
select is(tests.resume() -> 'today' ->> 'found', '0', 'aujourd''hui : personne n''a trouvé');
select is(tests.resume() -> 'today' -> 'me', 'null'::jsonb, 'partie en cours : pas de position');
select ok(position('SALLE' in tests.resume()::text) = 0, 'résumé : jamais la solution du jour');
select ok(position('TABLE' in tests.resume()::text) = 0, 'résumé : jamais un mot essayé');
select tests.logout();

-- =============================================================================
-- 3. Après la partie : place, comparaison, badges
-- =============================================================================
select tests.login_as('a.m1');
select is(jargo.submit_guess('SALLE') ->> 'status', 'gagnee', 'a.m1 trouve au premier essai');
select is(tests.resume() -> 'today' -> 'me', '{"rank": 1, "others": 0, "better_than": null}'::jsonb,
  'a.m1 : 1er à trouver ; aucun autre joueur n''a fini : pas de pourcentage');
select is(tests.resume() -> 'today' -> 'distribution', '[1, 0, 0, 0, 0, 0]'::jsonb, 'aujourd''hui : répartition');
select is(tests.resume() -> 'yesterday' -> 'me', '{"rank": 2, "others": 3, "better_than": 100}'::jsonb,
  'veille, a.m1 (2 essais) : 2e à trouver, mieux que 100 %');
select is(tests.badges(), 'mieux_50×1 mieux_90×1 premier×1 un_coup×1',
  'a.m1 : mieux que 50 et 90 % hier, premier et en un coup aujourd''hui (pas de « mieux que » le jour même)');
select tests.logout();

select tests.login_as('a.m3');
select is(tests.badges(), 'mieux_50×1 premier×1', 'a.m3 : premier hier, mieux que 66 % (pas 90)');
select tests.logout();

select tests.login_as('a.admin');
select is(tests.badges(), 'pas_trouve×1', 'admin : mot pas trouvé');
select is(tests.resume() -> 'yesterday' -> 'me' ->> 'better_than', '0', 'défaite : mieux que 0 %');
select tests.logout();

select tests.login_as('a.m4');
select is(tests.badges(), '', 'a.m4 : partie non finie hier : aucun badge');
select is(tests.resume() -> 'yesterday' -> 'me', 'null'::jsonb, 'partie non finie : pas de position');
select tests.logout();

-- =============================================================================
-- 4. Isolation entre CSE
-- =============================================================================
select tests.login_as('b.m1');
select is(tests.resume() -> 'today' ->> 'players', '1', 'B : seulement ses parties');
select is(tests.resume() -> 'today' -> 'me' ->> 'rank', '1', 'B : 1er à trouver dans son CSE');
select is(tests.resume() -> 'yesterday', 'null'::jsonb, 'B : pas de mot hier, pas de veille');
select is(tests.badges(), 'premier×1', 'B : premier ; les parties de A ne comptent pas');
select tests.logout();

select tests.login_as('nobody');
select is(tests.resume() ->> 'erreur', 'Accès refusé.', 'compte sans CSE : refusé');
select tests.logout();

-- =============================================================================
-- 5. Départ d'un membre, module suspendu
-- =============================================================================
delete from platform.memberships where user_id = tests.id('a.m3');
select tests.login_as('a.m1');
select is(tests.resume() -> 'yesterday' ->> 'players', '5', 'départ d''un membre : sa partie compte toujours (anonymisée)');
select is(tests.badges(), 'mieux_50×1 mieux_90×1 premier×1 un_coup×1', 'départ d''un membre : badges des autres inchangés');
select tests.logout();

update platform.org_modules set disabled_at = now() where org_id = tests.id('a.org') and module = 'jargo';
select tests.login_as('a.m1');
select is(tests.resume() ->> 'erreur', 'Module indisponible.', 'module suspendu : refusé');
select tests.logout();

select * from finish();
rollback;
