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

-- Heure de Paris d'un jour relatif (les badges dépendent de l'heure : « lève-tôt » avant 8 h).
create function tests.paris(p_jours integer, p_heure text) returns timestamptz
language sql stable as $$ select ((jargo_private.current_day() + p_jours) + p_heure::time) at time zone 'Europe/Paris' $$;

-- Hier sur A : m3 trouve le premier (3 essais), m1 en 2, m2 en 6, admin perd, m4 ne finit pas.
insert into jargo.games (org_id, puzzle_id, day, user_id, status, attempts, finished_at) values
  (tests.id('a.org'), tests.id('a.hier'), jargo_private.current_day() - 1, tests.id('a.m3'),    'gagnee', 3, tests.paris(-1, '10:00')),
  (tests.id('a.org'), tests.id('a.hier'), jargo_private.current_day() - 1, tests.id('a.m1'),    'gagnee', 2, tests.paris(-1, '10:30')),
  (tests.id('a.org'), tests.id('a.hier'), jargo_private.current_day() - 1, tests.id('a.m2'),    'gagnee', 6, tests.paris(-1, '11:00')),
  (tests.id('a.org'), tests.id('a.hier'), jargo_private.current_day() - 1, tests.id('a.admin'), 'perdue', 6, tests.paris(-1, '11:30')),
  (tests.id('a.org'), tests.id('a.hier'), jargo_private.current_day() - 1, tests.id('a.m4'),    'en_cours', 2, null);
-- Aujourd'hui sur B : b.m1 a trouvé en 4 (ne doit jamais compter pour A).
insert into jargo.games (org_id, puzzle_id, day, user_id, status, attempts, finished_at) values
  (tests.id('b.org'), tests.id('b.today'), jargo_private.current_day(), tests.id('b.m1'), 'gagnee', 4, tests.paris(0, '09:00'));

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
select tests.logout();
-- Heure fixée (sinon « lève-tôt » dépendrait de l'heure du test).
update jargo.games set finished_at = tests.paris(0, '09:30') where user_id = tests.id('a.m1') and day = jargo_private.current_day();
select tests.login_as('a.m1');
select is(tests.resume() -> 'today' -> 'me', '{"rank": 1, "others": 0, "better_than": null}'::jsonb,
  'a.m1 : 1er à trouver ; aucun autre joueur n''a fini : pas de pourcentage');
select is(tests.resume() -> 'today' -> 'distribution', '[1, 0, 0, 0, 0, 0]'::jsonb, 'aujourd''hui : répartition');
select is(tests.resume() -> 'yesterday' -> 'me', '{"rank": 2, "others": 3, "better_than": 100}'::jsonb,
  'veille, a.m1 (2 essais) : 2e à trouver, mieux que 100 %');
select is(tests.badges(), 'deux_coups×1 mieux_50×1 mieux_90×1 premier×1 un_coup×1',
  'a.m1 : en 2 coups et mieux que 50 et 90 % hier, premier et en un coup aujourd''hui (pas de « mieux que » le jour même)');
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
-- 3 bis. Badges validés par Lucas le 07/12/2026 : séries, fidèle, lève-tôt, seul, deux coups
-- =============================================================================
-- a.m5 : 10 victoires d'affilée (J-12 à J-3), puis une défaite (J-2). a.m6 et a.m7 perdent à J-5.
insert into auth.users (id, email) values
  (tests.new_id('a.m5'), 'm5@a.test'), (tests.new_id('a.m6'), 'm6@a.test'), (tests.new_id('a.m7'), 'm7@a.test');
insert into platform.memberships (user_id, org_id, role, display_name, last_seen_at)
select tests.id(k), tests.id('a.org'), 'member', k, now() from unnest(array['a.m5', 'a.m6', 'a.m7']) k;
insert into jargo_private.puzzles (id, org_id, day, solution)
select tests.new_id('a.j' || d), tests.id('a.org'), jargo_private.current_day() - d, 'TABLE' from generate_series(2, 12) d;
insert into jargo.games (org_id, puzzle_id, day, user_id, status, attempts, finished_at)
select tests.id('a.org'), tests.id('a.j' || d), jargo_private.current_day() - d, tests.id('a.m5'),
       case when d = 2 then 'perdue' else 'gagnee' end,
       case when d = 2 then 6 when d = 4 then 2 else 3 end,
       tests.paris(-d, case when d = 6 then '07:15' else '12:00' end)
  from generate_series(2, 12) d;
insert into jargo.games (org_id, puzzle_id, day, user_id, status, attempts, finished_at)
select tests.id('a.org'), tests.id('a.j5'), jargo_private.current_day() - 5, tests.id(k), 'perdue', 6, tests.paris(-5, '13:00')
  from unnest(array['a.m6', 'a.m7']) k;

select tests.login_as('a.m5');
select is(tests.badges(),
  'deux_coups×1 fidele_10×1 leve_tot×1 pas_trouve×1 premier×10 serie_3×1 serie_7×1 seul×1',
  'a.m5 : deux coups (J-4), 10 parties, lève-tôt (7 h 15), seul à J-5 (2 autres ont perdu, trop peu pour « mieux que »), 10 fois premier, séries 3 et 7 jours, une défaite');
select is((select b ->> 'last_day' from jsonb_array_elements(jargo.get_summary() -> 'badges') b where b ->> 'code' = 'serie_7'),
  (jargo_private.current_day() - 6)::text, 'série de 7 : obtenue le 7e jour (J-6)');
select is((select b ->> 'last_day' from jsonb_array_elements(jargo.get_summary() -> 'badges') b where b ->> 'code' = 'fidele_10'),
  (jargo_private.current_day() - 3)::text, 'fidèle 10 : obtenu à la 10e partie terminée (J-3)');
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
select is(tests.badges(), 'deux_coups×1 mieux_50×1 mieux_90×1 premier×1 un_coup×1', 'départ d''un membre : badges des autres inchangés');
select tests.logout();

update platform.org_modules set disabled_at = now() where org_id = tests.id('a.org') and module = 'jargo';
select tests.login_as('a.m1');
select is(tests.resume() ->> 'erreur', 'Module indisponible.', 'module suspendu : refusé');
select tests.logout();

select * from finish();
rollback;
