-- =============================================================================
-- JARGO J1 — Schéma jargo : droits (liste fermée), clés composites, isolation entre
-- CSE, solution jamais lisible avant la fin de sa partie, essais contrôlés côté
-- serveur, mots des autres masqués pendant la partie, anonymisation au départ,
-- module suspendu.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- Jeu d'essai : celui du socle (fixtures/platform.psql), JARGO actif sur a et b.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- Jeu d'essai JARGO (en postgres, sans RLS)
-- -----------------------------------------------------------------------------
insert into platform.org_modules (org_id, module) values (tests.id('a.org'), 'jargo'), (tests.id('b.org'), 'jargo');

-- Mot du jour de A connu (SALLE) ; mot d'hier de A (ARBRE) avec une partie jouée par a.m1.
-- B n'a pas encore de mot du jour : il sera tiré au premier appel.
insert into jargo_private.puzzles (id, org_id, day, solution) values
  (tests.new_id('a.today'), tests.id('a.org'), jargo_private.current_day(),     'SALLE'),
  (tests.new_id('a.hier'),  tests.id('a.org'), jargo_private.current_day() - 1, 'ARBRE');
insert into jargo.games (id, org_id, puzzle_id, day, user_id, status, attempts, finished_at) values
  (tests.new_id('g.a.hier'), tests.id('a.org'), tests.id('a.hier'), jargo_private.current_day() - 1, tests.id('a.m1'), 'gagnee', 2, now() - interval '1 day');
insert into jargo.guesses (game_id, org_id, position, word, feedback) values
  (tests.id('g.a.hier'), tests.id('a.org'), 1, 'AMBRE', '20222'),
  (tests.id('g.a.hier'), tests.id('a.org'), 2, 'ARBRE', '22222');

-- Outils : appel de submit_guess ; renvoie « statut tentatives réponse-du-dernier-essai
-- solution » ou « erreur : <message> ».
create function tests.jouer(p_word text) returns text
language plpgsql as $$
declare s jsonb;
begin
  s := jargo.submit_guess(p_word);
  return concat_ws(' ', s ->> 'status', s ->> 'attempts', s -> 'guesses' -> -1 ->> 'feedback', s ->> 'solution');
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

create function tests.jargo_today() returns text
language plpgsql as $$
declare s jsonb;
begin
  s := jargo.get_today();
  return concat_ws(' ', s ->> 'status', s ->> 'attempts', s ->> 'word_length', s ->> 'max_attempts', coalesce(s ->> 'solution', '-'));
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

-- Fonctions des schémas jargo et jargo_private qu'un rôle peut exécuter.
create function tests.jargo_functions(p_role text) returns text[]
language sql stable as $$
  select coalesce(array_agg(n.nspname || '.' || p.proname order by n.nspname, p.proname), '{}')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('jargo', 'jargo_private') and has_function_privilege(p_role, p.oid, 'EXECUTE')
$$;

-- Tables de jargo et jargo_private où un rôle a un droit (lecture ou écriture, table ou colonne).
create function tests.jargo_tables(p_role text, p_write boolean) returns text[]
language sql stable as $$
  select coalesce(array_agg(ns.nspname || '.' || c.relname order by ns.nspname, c.relname), '{}')
    from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname in ('jargo', 'jargo_private') and c.relkind in ('r', 'p', 'v')
     and case when p_write
              then has_table_privilege(p_role, c.oid, 'INSERT') or has_table_privilege(p_role, c.oid, 'DELETE')
                   or has_any_column_privilege(p_role, c.oid, 'UPDATE') or has_any_column_privilege(p_role, c.oid, 'INSERT')
              else has_any_column_privilege(p_role, c.oid, 'SELECT') end
$$;

-- Tables de jargo où l'appelant voit au moins une ligne du CSE donné.
create function tests.jargo_tables_with_rows_of(p_org uuid) returns text[]
language plpgsql as $$
declare r record; n bigint; res text[] := '{}';
begin
  for r in select c.relname from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
            join pg_attribute a on a.attrelid = c.oid and a.attname = 'org_id'
           where ns.nspname = 'jargo' and c.relkind = 'r' order by c.relname loop
    execute format('select count(*) from jargo.%I where org_id = $1', r.relname) into n using p_org;
    if n > 0 then res := res || r.relname::text; end if;
  end loop;
  return res;
end $$;

grant execute on all functions in schema tests to anon, authenticated;

-- =============================================================================
-- 1. Schémas, tables, droits (liste fermée)
-- =============================================================================
select has_schema('jargo', 'le schéma jargo existe');
select has_schema('jargo_private', 'le schéma jargo_private existe');
select tables_are('jargo', array['games', 'guesses']::name[], 'jargo : parties et essais, et aucune autre');
select tables_are('jargo_private', array['words', 'puzzles']::name[], 'jargo_private : dictionnaire et mots du jour, et aucune autre');
select is((select name from platform.modules where code = 'jargo'), 'Jargo', 'catalogue du socle : jargo');

select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('jargo', 'jargo_private') and c.relkind in ('r', 'p') and not c.relrowsecurity),
  '{}'::text[], 'RLS activée sur toutes les tables de jargo et jargo_private');

select schema_privs_are('jargo', 'anon', array[]::text[], 'anon : aucun accès au schéma jargo');
select schema_privs_are('jargo', 'authenticated', array['USAGE'], 'authenticated : USAGE seul sur jargo');
select schema_privs_are('jargo_private', 'anon', array[]::text[], 'anon : aucun accès à jargo_private');
select schema_privs_are('jargo_private', 'authenticated', array['USAGE'], 'authenticated : USAGE seul sur jargo_private (aides RLS)');
select schema_privs_are('jargo_private', 'service_role', array[]::text[], 'service_role : aucun accès à jargo_private');

select is(tests.jargo_tables('anon', false), '{}'::text[], 'anon : aucune table lisible');
select is(tests.jargo_tables('authenticated', false), array['jargo.games', 'jargo.guesses'],
  'authenticated : lit parties et essais ; ni le dictionnaire ni les mots du jour (solutions)');
select is(tests.jargo_tables('service_role', false), '{}'::text[], 'service_role : aucune table lisible');
select is(tests.jargo_tables('anon', true), '{}'::text[], 'anon : aucune écriture');
select is(tests.jargo_tables('authenticated', true), '{}'::text[], 'authenticated : aucune écriture directe');
select is(tests.jargo_tables('service_role', true), '{}'::text[], 'service_role : aucune écriture directe');

select is(tests.jargo_functions('anon'), '{}'::text[], 'anon : aucune fonction de jargo');
select is(tests.jargo_functions('authenticated'),
  array['jargo.get_summary', 'jargo.get_today', 'jargo.solution', 'jargo.submit_guess',
        'jargo_private.current_day', 'jargo_private.guesses_visible', 'jargo_private.in_my_org'],
  'authenticated : get_summary, get_today, submit_guess, solution et les 3 aides RLS, rien d''autre (ni feedback, ni ensure_puzzle, ni state, ni score, day_summary, badges)');
select is(tests.jargo_functions('service_role'), '{}'::text[], 'service_role : aucune fonction de jargo');

select is(
  (select coalesce(array_agg(n.nspname || '.' || p.proname order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('jargo', 'jargo_private')
      and not (p.prosecdef and p.proconfig = array['search_path=""'])),
  '{}'::text[], 'toutes les fonctions de jargo : security definer, search_path vide');

-- Le socle n'a pas bougé.
select is(tests.executable_functions('service_role'),
  array['platform.can_access_platform', 'platform.can_join', 'platform.count_join_attempts', 'platform.invite_admin', 'platform.record_join_attempt', 'platform.set_org_module'],
  'socle : fonctions du rôle serveur inchangées');

select cmp_ok((select count(*)::int from jargo_private.words where is_solution), '>=', 300, 'dictionnaire de départ : au moins 300 mots solutions');
select is((select count(*)::int from jargo_private.words where word !~ '^[A-Z]{5}$'), 0, 'dictionnaire : 5 lettres majuscules sans accents');

-- =============================================================================
-- 2. Clés étrangères composites (en postgres : même sans RLS, la base refuse)
-- =============================================================================
select throws_ok(format($$insert into jargo.games (org_id, puzzle_id, day, user_id)
                          values (%L, %L, jargo_private.current_day(), %L)$$, tests.id('b.org'), tests.id('a.today'), tests.id('b.m1')),
  '23503', null, 'partie du CSE B sur le mot du jour du CSE A : refusée');
select throws_ok(format($$insert into jargo.games (org_id, puzzle_id, day, user_id)
                          values (%L, %L, jargo_private.current_day(), %L)$$, tests.id('a.org'), tests.id('a.today'), tests.id('b.m1')),
  '23503', null, 'membre du CSE B joueur sur le CSE A : refusé');
select throws_ok(format($$insert into jargo.games (org_id, puzzle_id, day, user_id)
                          values (%L, %L, jargo_private.current_day(), %L)$$, tests.id('a.org'), tests.id('a.hier'), tests.id('a.m2')),
  '23503', null, 'partie dont le jour ne correspond pas au mot : refusée');
select throws_ok(format($$insert into jargo.guesses (game_id, org_id, position, word, feedback)
                          values (%L, %L, 3, 'TABLE', '00000')$$, tests.id('g.a.hier'), tests.id('b.org')),
  '23503', null, 'essai rattaché à la partie d''un autre CSE : refusé');
select throws_ok($$insert into jargo_private.words (word) values ('élève')$$, '23514', null, 'dictionnaire : mot accentué refusé');
select throws_ok(format($$update jargo.games set status = 'perdue', finished_at = now() where id = %L$$, tests.id('g.a.hier')),
  '23514', null, 'partie perdue en moins de 6 essais : refusée');

-- =============================================================================
-- 3. Réponse lettre par lettre (lettres en double comme dans Wordle)
-- =============================================================================
select is(jargo_private.feedback('SALLE', 'SALLE'), '22222', 'mot trouvé');
select is(jargo_private.feedback('ALLER', 'SALLE'), '11210', 'lettres présentes ailleurs et bien placées');
select is(jargo_private.feedback('TASSE', 'SAUCE'), '02102', 'lettre en double : un seul S compté');
select is(jargo_private.feedback('BELLE', 'BALLE'), '20222', 'E présent une seule fois, déjà bien placé : second E absent');
select is(jargo_private.feedback('CHIEN', 'PLUME'), '00010', 'une seule lettre présente');
select is(jargo_private.normalize('  élève '), 'ELEVE', 'saisie normalisée : majuscules, sans accents ni espaces');

-- =============================================================================
-- 4. Jouer : contrôles côté serveur
-- =============================================================================
select tests.login_as('a.m1');
select is(tests.jargo_today(), 'a_jouer 0 5 6 -', 'membre A : partie du jour à jouer, sans solution');
select is((select count(*)::int from jargo.games where day = jargo_private.current_day()), 0, 'get_today ne crée pas de partie');
select is(tests.jouer('abc'), 'erreur : Mot de 5 lettres attendu.', 'mot trop court : refusé');
select is(tests.jouer('ŒUVRE'), 'erreur : Mot de 5 lettres attendu.', 'lettre hors alphabet : refusée');
select is(tests.jouer(null), 'erreur : Mot de 5 lettres attendu.', 'aucun mot : refusé');
select is(tests.jouer('ZZZZZ'), 'erreur : Mot inconnu.', 'mot hors dictionnaire : refusé');
select is((select count(*)::int from jargo.games where day = jargo_private.current_day()), 0, 'mot refusé : aucune partie créée, aucun essai compté');
select is(tests.jouer('élève'), 'en_cours 1 01002', 'premier essai (saisie accentuée normalisée) : partie créée');
select is(tests.jouer('aller'), 'en_cours 2 11210', 'deuxième essai');
select is(tests.jouer('Salle'), 'gagnee 3 22222 SALLE', 'mot trouvé au 3e essai : gagnée, solution renvoyée');
select is(tests.jouer('TABLE'), 'erreur : Partie terminée.', 'partie gagnée : plus d''essai');
select is(tests.jargo_today(), 'gagnee 3 5 6 SALLE', 'get_today : partie gagnée, solution visible');
select throws_ok($$select count(*) from jargo_private.puzzles$$, '42501', null, 'mots du jour (solutions) : illisibles en direct');
select throws_ok($$select count(*) from jargo_private.words$$, '42501', null, 'dictionnaire : illisible en direct');
select throws_ok($$select jargo_private.feedback('SALLE', 'TABLE')$$, '42501', null, 'feedback : non appelable (sinon on testerait des solutions)');
select throws_ok(format($$select jargo_private.state(%L, %L)$$, tests.id('a.today'), tests.id('a.m2')), '42501', null,
  'state : non appelable (solution d''un autre)');
select tests.logout();

-- Mots des autres masqués pendant la partie.
select tests.login_as('a.m2');
select is(tests.jouer('CHIEN'), 'en_cours 1 00010', 'a.m2 : premier essai');
select is((select count(*)::int from jargo.guesses g join jargo.games x on x.id = g.game_id
            where x.user_id = tests.id('a.m1') and x.day = jargo_private.current_day()), 0,
  'partie en cours : mots essayés par un collègue invisibles');
select is((select attempts from jargo.games where user_id = tests.id('a.m1') and day = jargo_private.current_day()), 3::smallint,
  'partie en cours : résultat d''un collègue (nombre d''essais) visible');
select is((select count(*)::int from jargo.guesses where game_id = tests.id('g.a.hier')), 2, 'jour passé : mots essayés visibles');
select is(tests.jouer('TABLE'), 'en_cours 2 02022', 'a.m2 : 2e essai');
select is(tests.jouer('PLUME'), 'en_cours 3 01002', 'a.m2 : 3e essai');
select is(tests.jouer('ROUGE'), 'en_cours 4 00002', 'a.m2 : 4e essai');
select is(tests.jouer('VERTE'), 'en_cours 5 00002', 'a.m2 : 5e essai');
select is(tests.jouer('BALLE'), 'perdue 6 02222 SALLE', 'a.m2 : 6e essai manqué : perdue, solution renvoyée');
select is(tests.jouer('SALLE'), 'erreur : Partie terminée.', 'partie perdue : plus d''essai');
select is((select count(*)::int from jargo.guesses g join jargo.games x on x.id = g.game_id
            where x.user_id = tests.id('a.m1') and x.day = jargo_private.current_day()), 3,
  'partie terminée : mots essayés par un collègue visibles');
select tests.logout();

-- Admin du CSE sans partie : voit les résultats, pas les mots du jour.
select tests.login_as('a.admin');
select is((select count(*)::int from jargo.games where day = jargo_private.current_day()), 2, 'admin A : parties du jour de son CSE');
select is((select count(*)::int from jargo.guesses g join jargo.games x on x.id = g.game_id where x.day = jargo_private.current_day()), 0,
  'admin A sans partie terminée : aucun mot du jour essayé par les autres');
select tests.logout();

-- Solution d'un jour passé seulement.
select tests.login_as('a.m1');
select is(jargo.solution(jargo_private.current_day() - 1), 'ARBRE', 'solution d''hier : visible');
select is(jargo.solution(jargo_private.current_day()), null, 'solution du jour : jamais par jargo.solution');
select tests.logout();
select tests.login_as('b.m1');
select is(jargo.solution(jargo_private.current_day() - 1), null, 'membre B : solution d''hier du CSE A invisible');
select tests.logout();

-- =============================================================================
-- 5. Isolation entre CSE ; mot du jour tiré au premier appel
-- =============================================================================
select is(tests.jargo_tables_with_rows_of(tests.id('a.org')), array['games', 'guesses'], 'jeu d''essai : le CSE A a des lignes dans chaque table');

select tests.login_as('b.m1');
select is(tests.jargo_tables_with_rows_of(tests.id('a.org')), '{}'::text[], 'membre B : aucune ligne du CSE A, dans aucune table');
select is(tests.jargo_today(), 'a_jouer 0 5 6 -', 'membre B : sa propre partie du jour');
select tests.logout();
select is((select count(*)::int from jargo_private.puzzles where org_id = tests.id('b.org') and day = jargo_private.current_day()), 1,
  'mot du jour de B tiré au premier appel');
select ok((select solution from jargo_private.puzzles where org_id = tests.id('b.org')) in (select word from jargo_private.words where is_solution),
  'mot du jour de B : un mot solution du dictionnaire');
select tests.login_as('b.m2');
select is(tests.jargo_today(), 'a_jouer 0 5 6 -', 'second membre de B');
select tests.logout();
select is((select count(*)::int from jargo_private.puzzles where org_id = tests.id('b.org')), 1, 'un seul mot du jour pour B (même mot pour tous)');

select tests.login_as('nobody');
select is(tests.jargo_today(), 'erreur : Accès refusé.', 'compte sans CSE : refusé');
select is(tests.jouer('TABLE'), 'erreur : Accès refusé.', 'compte sans CSE : aucun essai');
select is((select count(*)::int from jargo.games), 0, 'compte sans CSE : aucune partie visible');
select tests.logout();

select tests.login_as('super');
select is((select count(distinct org_id)::int from jargo.games), 1, 'super-admin : voit les parties de tous les CSE (comme le socle)');
select is((select count(*)::int from jargo.guesses g join jargo.games x on x.id = g.game_id where x.day = jargo_private.current_day()), 0,
  'super-admin : aucun mot du jour essayé (pas d''aide pendant la journée)');
select is((select count(*)::int from jargo.guesses where game_id = tests.id('g.a.hier')), 2, 'super-admin : mots d''hier visibles');
select is(tests.jargo_today(), 'erreur : Accès refusé.', 'super-admin sans CSE : ne joue pas');
select tests.logout();

select tests.login_anon();
select throws_ok($$select count(*) from jargo.games$$, '42501', null, 'visiteur : parties inaccessibles');
select throws_ok($$select jargo.get_today()$$, '42501', null, 'visiteur : get_today non appelable');
select throws_ok($$select jargo.submit_guess('TABLE')$$, '42501', null, 'visiteur : submit_guess non appelable');
select tests.logout();

-- =============================================================================
-- 6. Aucune écriture directe
-- =============================================================================
select tests.login_as('a.m1');
select throws_ok($$update jargo.games set status = 'gagnee'$$, '42501', null, 'membre : aucune modification directe de partie');
select throws_ok(format($$insert into jargo.guesses (game_id, org_id, position, word, feedback)
                          values (%L, %L, 4, 'SALLE', '22222')$$, tests.id('g.a.hier'), tests.id('a.org')),
  '42501', null, 'membre : aucune insertion directe d''essai');
select throws_ok($$delete from jargo.guesses$$, '42501', null, 'membre : aucune suppression directe');
select tests.logout();

-- =============================================================================
-- 7. Tirage : pas deux fois le même mot en un an tant que c'est possible
-- =============================================================================
update jargo_private.words set is_solution = word in ('SALLE', 'ARBRE', 'TABLE');
select isnt(jargo_private.ensure_puzzle(tests.id('a.org'), jargo_private.current_day() + 1), null::uuid, 'tirage du lendemain');
select is((select solution from jargo_private.puzzles where org_id = tests.id('a.org') and day = jargo_private.current_day() + 1),
  'TABLE', 'tirage : le seul mot pas encore tiré par le CSE');
select isnt(jargo_private.ensure_puzzle(tests.id('a.org'), jargo_private.current_day() + 2), null::uuid,
  'tous les mots déjà tirés : un mot quand même');
select is(jargo_private.ensure_puzzle(tests.id('a.org'), jargo_private.current_day()), tests.id('a.today'),
  'mot du jour existant : jamais retiré');

-- =============================================================================
-- 8. Départ d'un membre : parties et essais gardés, anonymisés
-- =============================================================================
select tests.login_as('a.admin');
select lives_ok($$select platform.remove_member(tests.id('a.m2'))$$, 'admin A retire a.m2 du CSE (remove_member du socle)');
select tests.logout();
select is((select count(*)::int from jargo.games where user_id = tests.id('a.m2')), 0, 'plus aucun lien vers le compte parti');
select is((select count(*)::int from jargo.games where org_id = tests.id('a.org') and user_id is null and status = 'perdue'), 1,
  'partie gardée, anonymisée, avec son org_id');
select is((select count(*)::int from jargo.guesses g join jargo.games x on x.id = g.game_id
            where x.org_id = tests.id('a.org') and x.user_id is null), 6, 'essais gardés');

-- =============================================================================
-- 9. Module suspendu : plus rien de visible ni de jouable
-- =============================================================================
update platform.org_modules set disabled_at = now() where org_id = tests.id('a.org') and module = 'jargo';
select tests.login_as('a.m1');
select is((select count(*)::int from jargo.games), 0, 'JARGO suspendu sur A : aucune partie visible, même les siennes');
select is((select count(*)::int from jargo.guesses), 0, 'JARGO suspendu sur A : aucun essai visible');
select is(tests.jargo_today(), 'erreur : Module indisponible.', 'JARGO suspendu sur A : get_today refusé');
select is(tests.jouer('TABLE'), 'erreur : Module indisponible.', 'JARGO suspendu sur A : aucun essai');
select is(jargo.solution(jargo_private.current_day() - 1), null, 'JARGO suspendu sur A : aucune solution');
select tests.logout();
select tests.login_as('b.m1');
select is(tests.jargo_today(), 'a_jouer 0 5 6 -', 'CSE B non concerné par la suspension de A');
select tests.logout();

-- Module jamais activé : même refus.
delete from platform.org_modules where org_id = tests.id('b.org') and module = 'jargo';
select tests.login_as('b.m1');
select is(tests.jargo_today(), 'erreur : Module indisponible.', 'JARGO non activé : refusé');
select tests.logout();

select * from finish();
rollback;
