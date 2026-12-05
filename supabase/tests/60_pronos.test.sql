-- =============================================================================
-- PRONOS P1 — Schéma pronos : droits (liste fermée), isolation entre CSE,
-- module suspendu, verrouillage côté serveur, visibilité des pronostics.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- Jeu d'essai : celui du socle (fixtures/platform.psql), PRONOS actif sur a et b,
-- plus un catalogue et des concours ci-dessous.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- Jeu d'essai PRONOS (en postgres, sans RLS)
-- -----------------------------------------------------------------------------
insert into platform.org_modules (org_id, module) values (tests.id('b.org'), 'pronos');

insert into pronos.competitions (id, sport, name, season, starts_at, ends_at) values
  (tests.new_id('cup'),   'football', 'Coupe test',  '2026', now() - interval '10 days', now() + interval '30 days'),
  (tests.new_id('cup2'),  'football', 'Autre coupe', '2026', now() - interval '10 days', now() + interval '30 days');
insert into pronos.stages (id, competition_id, code, name, position, knockout) values
  (tests.new_id('groupes'), tests.id('cup'),  'groupes', 'Phase de groupes', 1, false),
  (tests.new_id('finale'),  tests.id('cup'),  'finale',  'Finale',           9, true),
  (tests.new_id('g2'),      tests.id('cup2'), 'groupes', 'Phase de groupes', 1, false);
insert into pronos.teams (id, sport, name, short_name, flag) values
  (tests.new_id('fra'), 'football', 'France',    'FRA', 'fr'),
  (tests.new_id('esp'), 'football', 'Espagne',   'ESP', 'es'),
  (tests.new_id('eng'), 'football', 'Angleterre', 'ENG', 'gb-eng');
insert into pronos.matches (id, competition_id, stage_id, home_team_id, away_team_id, home_label, away_label, kickoff_at, status) values
  (tests.new_id('m.futur'),   tests.id('cup'),  tests.id('groupes'), tests.id('fra'), tests.id('esp'), null, null, now() + interval '1 day', 'prevu'),
  (tests.new_id('m.passe'),   tests.id('cup'),  tests.id('groupes'), tests.id('fra'), tests.id('eng'), null, null, now() - interval '1 hour', 'en_cours'),
  (tests.new_id('m.inconnu'), tests.id('cup'),  tests.id('finale'),  null, null, 'Vainqueur A', 'Vainqueur B', now() + interval '20 days', 'prevu'),
  (tests.new_id('m.reporte'), tests.id('cup'),  tests.id('groupes'), tests.id('esp'), tests.id('eng'), null, null, now() + interval '2 days', 'reporte'),
  (tests.new_id('m.autre'),   tests.id('cup2'), tests.id('g2'),      tests.id('esp'), tests.id('fra'), null, null, now() + interval '1 day', 'prevu');

insert into pronos.contests (id, org_id, kind, competition_id, title, status, closes_at, resolves_at) values
  (tests.new_id('a.cdm'),   tests.id('a.org'), 'evenement', tests.id('cup'), 'Concours A', 'ouvert',    now() + interval '30 days', now() + interval '31 days'),
  (tests.new_id('a.draft'), tests.id('a.org'), 'quotidien', null,            'Brouillon A', 'brouillon', now() + interval '30 days', now() + interval '31 days'),
  (tests.new_id('a.fini'),  tests.id('a.org'), 'quotidien', null,            'Saison finie', 'termine',  now() + interval '30 days', now() + interval '31 days'),
  (tests.new_id('b.daily'), tests.id('b.org'), 'quotidien', null,            'Quotidien B', 'ouvert',    now() + interval '30 days', now() + interval '31 days');

insert into pronos.questions (id, org_id, contest_id, kind, match_id, competition_id, label, locks_at) values
  (tests.new_id('a.q.futur'),   tests.id('a.org'), tests.id('a.cdm'),   'score',   tests.id('m.futur'),   tests.id('cup'), null, null),
  (tests.new_id('a.q.passe'),   tests.id('a.org'), tests.id('a.cdm'),   'score',   tests.id('m.passe'),   tests.id('cup'), null, null),
  (tests.new_id('a.q.inconnu'), tests.id('a.org'), tests.id('a.cdm'),   'score',   tests.id('m.inconnu'), tests.id('cup'), null, null),
  (tests.new_id('a.q.reporte'), tests.id('a.org'), tests.id('a.cdm'),   'score',   tests.id('m.reporte'), tests.id('cup'), null, null),
  (tests.new_id('a.q.vainq'),   tests.id('a.org'), tests.id('a.cdm'),   'choix',   null, null, 'Vainqueur ?',  now() + interval '5 days'),
  (tests.new_id('a.q.draft'),   tests.id('a.org'), tests.id('a.draft'), 'oui_non', null, null, 'Brouillon ?',  now() + interval '5 days'),
  (tests.new_id('a.q.fini'),    tests.id('a.org'), tests.id('a.fini'),  'oui_non', null, null, 'Finie ?',      now() + interval '5 days'),
  (tests.new_id('b.q.ouinon'),  tests.id('b.org'), tests.id('b.daily'), 'oui_non', null, null, 'Pluie ?',      now() + interval '5 days'),
  (tests.new_id('b.q.nombre'),  tests.id('b.org'), tests.id('b.daily'), 'nombre',  null, null, 'Combien ?',    now() - interval '1 hour'),
  (tests.new_id('b.q.choix'),   tests.id('b.org'), tests.id('b.daily'), 'choix',   null, null, 'Menu ?',       now() + interval '5 days');

insert into pronos.question_choices (id, org_id, question_id, label, team_id) values
  (tests.new_id('a.c.fra'), tests.id('a.org'), tests.id('a.q.vainq'), 'France',  tests.id('fra')),
  (tests.new_id('a.c.esp'), tests.id('a.org'), tests.id('a.q.vainq'), 'Espagne', tests.id('esp')),
  (tests.new_id('b.c.fri'), tests.id('b.org'), tests.id('b.q.choix'), 'Frites',  null);

-- Pronostics déjà saisis : a.m2 sur le match à venir et le match commencé ;
-- b.m1 sur la question « nombre » (verrouillée). a.admin est exclu du concours A.
insert into pronos.participants (contest_id, org_id, user_id, excluded_at) values
  (tests.id('a.cdm'),   tests.id('a.org'), tests.id('a.m2'),    null),
  (tests.id('a.cdm'),   tests.id('a.org'), tests.id('a.admin'), now()),
  (tests.id('b.daily'), tests.id('b.org'), tests.id('b.m1'),    null);
insert into pronos.predictions (org_id, contest_id, question_id, user_id, home_score, away_score, number_value) values
  (tests.id('a.org'), tests.id('a.cdm'),   tests.id('a.q.futur'),  tests.id('a.m2'), 2, 1, null),
  (tests.id('a.org'), tests.id('a.cdm'),   tests.id('a.q.passe'),  tests.id('a.m2'), 0, 0, null),
  (tests.id('b.org'), tests.id('b.daily'), tests.id('b.q.nombre'), tests.id('b.m1'), null, null, 42);

-- Outils : appel de save_prediction, résultat « ok » ou « erreur : <message> ».
create function tests.save(p_question text, p_home int default null, p_away int default null,
                           p_choice text default null, p_number numeric default null, p_bool boolean default null)
returns text
language plpgsql as $$
begin
  perform pronos.save_prediction(tests.id(p_question), p_home::smallint, p_away::smallint,
                                 case when p_choice is null then null else tests.id(p_choice) end, p_number, p_bool);
  return 'ok';
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;
grant execute on function tests.save(text, int, int, text, numeric, boolean) to anon, authenticated;

-- Fonctions des schémas pronos et pronos_private qu'un rôle peut exécuter.
create function tests.pronos_functions(p_role text) returns text[]
language sql stable as $$
  select coalesce(array_agg(n.nspname || '.' || p.proname order by n.nspname, p.proname), '{}')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('pronos', 'pronos_private') and has_function_privilege(p_role, p.oid, 'EXECUTE')
$$;

-- Tables de pronos où un rôle a un droit d'écriture (table ou colonne).
create function tests.pronos_writable(p_role text) returns text[]
language sql stable as $$
  select coalesce(array_agg(c.relname::text order by c.relname), '{}')
    from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname in ('pronos', 'pronos_private') and c.relkind in ('r', 'p', 'v')
     and (has_table_privilege(p_role, c.oid, 'INSERT') or has_table_privilege(p_role, c.oid, 'DELETE')
          or has_any_column_privilege(p_role, c.oid, 'UPDATE') or has_any_column_privilege(p_role, c.oid, 'INSERT'))
$$;

-- Tables de pronos où l'appelant voit au moins une ligne du CSE donné.
create function tests.pronos_tables_with_rows_of(p_org uuid) returns text[]
language plpgsql as $$
declare r record; n bigint; res text[] := '{}';
begin
  for r in select c.relname from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
            join pg_attribute a on a.attrelid = c.oid and a.attname = 'org_id'
           where ns.nspname = 'pronos' and c.relkind = 'r' order by c.relname loop
    execute format('select count(*) from pronos.%I where org_id = $1', r.relname) into n using p_org;
    if n > 0 then res := res || r.relname::text; end if;
  end loop;
  return res;
end $$;

grant execute on all functions in schema tests to anon, authenticated;

-- =============================================================================
-- 1. Schémas, tables, droits (liste fermée)
-- =============================================================================
select has_schema('pronos', 'le schéma pronos existe');
select has_schema('pronos_private', 'le schéma pronos_private existe');
select tables_are('pronos', array['competitions', 'teams', 'stages', 'matches', 'contests', 'questions',
                                  'question_choices', 'participants', 'predictions']::name[],
  'pronos : catalogue (4), concours, questions, choix, participants, pronostics, et aucune autre');
select tables_are('pronos_private', array[]::name[], 'pronos_private : aucune table');

select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('pronos', 'pronos_private') and c.relkind in ('r', 'p') and not c.relrowsecurity),
  '{}'::text[], 'RLS activée sur toutes les tables de pronos');

select schema_privs_are('pronos', 'anon', array[]::text[], 'anon : aucun accès au schéma pronos');
select schema_privs_are('pronos', 'authenticated', array['USAGE'], 'authenticated : USAGE seul sur pronos');
select schema_privs_are('pronos_private', 'anon', array[]::text[], 'anon : aucun accès à pronos_private');
select schema_privs_are('pronos_private', 'service_role', array[]::text[], 'service_role : aucun accès à pronos_private');

select is(tests.pronos_writable('anon'), '{}'::text[], 'anon : aucune écriture dans pronos');
select is(tests.pronos_writable('authenticated'), '{}'::text[], 'authenticated : aucune écriture directe dans pronos');
select is(tests.pronos_writable('service_role'), '{}'::text[], 'service_role : aucune écriture directe dans pronos');

select is(tests.pronos_functions('anon'), '{}'::text[], 'anon : aucune fonction de pronos');
select is(tests.pronos_functions('authenticated'),
  array['pronos.save_prediction', 'pronos_private.in_my_org', 'pronos_private.question_lock_at', 'pronos_private.question_locked'],
  'authenticated : save_prediction et les 3 aides RLS, rien d''autre');
select is(tests.pronos_functions('service_role'), '{}'::text[], 'service_role : aucune fonction de pronos (P1)');

select is(
  (select coalesce(array_agg(n.nspname || '.' || p.proname order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('pronos', 'pronos_private')
      and not (p.prosecdef and p.proconfig = array['search_path=""'])),
  '{}'::text[], 'toutes les fonctions de pronos : security definer, search_path vide');

-- Le socle n'a pas bougé : mêmes listes fermées qu'avant PRONOS.
select is(tests.executable_functions('service_role'),
  array['platform.can_join', 'platform.invite_admin', 'platform.record_join_attempt', 'platform.set_org_module'],
  'socle : fonctions du rôle serveur inchangées');

-- =============================================================================
-- 2. Clés étrangères composites (en postgres : même sans RLS, la base refuse)
-- =============================================================================
select throws_ok(format($$insert into pronos.questions (org_id, contest_id, kind, label, locks_at)
                          values (%L, %L, 'oui_non', 'x', now())$$, tests.id('b.org'), tests.id('a.cdm')),
  '23503', null, 'question rattachée au concours d''un autre CSE : refusée');
select throws_ok(format($$insert into pronos.questions (org_id, contest_id, kind, match_id, competition_id)
                          values (%L, %L, 'score', %L, %L)$$, tests.id('a.org'), tests.id('a.cdm'), tests.id('m.autre'), tests.id('cup2')),
  '23503', null, 'question de match d''une autre compétition que celle du concours : refusée');
select throws_ok(format($$insert into pronos.question_choices (org_id, question_id, label)
                          values (%L, %L, 'x')$$, tests.id('b.org'), tests.id('a.q.vainq')),
  '23503', null, 'choix rattaché à la question d''un autre CSE : refusé');
select throws_ok(format($$insert into pronos.participants (contest_id, org_id, user_id)
                          values (%L, %L, %L)$$, tests.id('a.cdm'), tests.id('a.org'), tests.id('b.m1')),
  '23503', null, 'membre du CSE B inscrit au concours du CSE A : refusé');
select throws_ok(format($$insert into pronos.predictions (org_id, contest_id, question_id, user_id, choice_id)
                          values (%L, %L, %L, %L, %L)$$, tests.id('b.org'), tests.id('b.daily'), tests.id('b.q.choix'),
                          tests.id('b.m1'), tests.id('a.c.fra')),
  '23503', null, 'pronostic avec le choix d''une autre question : refusé');
select throws_ok(format($$insert into pronos.predictions (org_id, contest_id, question_id, user_id, bool_value)
                          values (%L, %L, %L, %L, true)$$, tests.id('a.org'), tests.id('a.cdm'), tests.id('a.q.vainq'), tests.id('a.m1')),
  '23503', null, 'pronostic sans participation : refusé');
select throws_ok(format($$insert into pronos.contests (org_id, kind, title, closes_at, resolves_at)
                          values (%L, 'evenement', 'x', now() + interval '1 day', now() + interval '2 days')$$, tests.id('a.org')),
  '23514', null, 'grand événement sans compétition du catalogue : refusé');

-- =============================================================================
-- 3. Isolation entre CSE
-- =============================================================================
select is(tests.pronos_tables_with_rows_of(tests.id('a.org')),
  array['contests', 'participants', 'predictions', 'question_choices', 'questions'],
  'jeu d''essai : le CSE A a des lignes dans chaque table de CSE');

select tests.login_as('a.m1');
select is(tests.pronos_tables_with_rows_of(tests.id('b.org')), '{}'::text[], 'membre A : aucune ligne du CSE B, dans aucune table');
select is((select array_agg(title order by title) from pronos.contests), array['Concours A', 'Saison finie'],
  'membre A : concours ouverts et terminés de son CSE, pas le brouillon');
select is((select count(*)::int from pronos.questions where contest_id = tests.id('a.draft')), 0,
  'membre A : aucune question d''un brouillon');
select is((select count(*)::int from pronos.matches), 5, 'membre A : lit le catalogue (PRONOS actif)');
select tests.logout();

select tests.login_as('a.admin');
select is((select count(*)::int from pronos.contests), 3, 'admin A : voit aussi le brouillon de son CSE');
select is((select count(*)::int from pronos.contests where org_id = tests.id('b.org')), 0, 'admin A : rien du CSE B');
select tests.logout();

select tests.login_as('b.m1');
select is(tests.pronos_tables_with_rows_of(tests.id('a.org')), '{}'::text[], 'membre B : aucune ligne du CSE A, dans aucune table');
select tests.logout();

select tests.login_as('nobody');
select is((select count(*)::int from pronos.contests), 0, 'compte sans CSE : aucun concours');
select is((select count(*)::int from pronos.matches), 0, 'compte sans CSE : pas de catalogue');
select is(tests.save('a.q.futur', 1, 0), 'erreur : Accès refusé.', 'compte sans CSE : aucun pronostic');
select tests.logout();

select tests.login_as('super');
select is((select count(distinct org_id)::int from pronos.contests), 2, 'super-admin : voit les deux CSE (comme le socle)');
select tests.logout();

select tests.login_anon();
select throws_ok($$select count(*) from pronos.contests$$, '42501', null, 'visiteur : concours inaccessibles');
select throws_ok($$select count(*) from pronos.matches$$, '42501', null, 'visiteur : catalogue inaccessible');
select throws_ok($$select pronos.save_prediction(gen_random_uuid(), 1::smallint, 0::smallint)$$, '42501', null,
  'visiteur : save_prediction non appelable');
select tests.logout();

-- =============================================================================
-- 4. Aucune écriture directe
-- =============================================================================
select tests.login_as('a.m1');
select throws_ok(format($$insert into pronos.predictions (org_id, contest_id, question_id, user_id, home_score, away_score)
                          values (%L, %L, %L, %L, 1, 0)$$, tests.id('a.org'), tests.id('a.cdm'), tests.id('a.q.futur'), tests.id('a.m1')),
  '42501', null, 'membre A : aucune insertion directe de pronostic');
select throws_ok($$update pronos.predictions set home_score = 5$$, '42501', null, 'membre A : aucune modification directe');
select throws_ok($$delete from pronos.predictions$$, '42501', null, 'membre A : aucune suppression directe');
select throws_ok($$update pronos.matches set home_score = 3, away_score = 0$$, '42501', null, 'membre A : catalogue non modifiable');
select tests.logout();
select tests.login_as('a.admin');
select throws_ok($$update pronos.contests set points_exact = 50$$, '42501', null, 'admin A : barème non modifiable en direct');
select tests.logout();

-- =============================================================================
-- 5. Enregistrer un pronostic : verrouillage côté serveur
-- =============================================================================
select tests.login_as('a.m1');
select is(tests.save('a.q.futur', 2, 2), 'ok', 'match à venir : pronostic enregistré');
select is(tests.save('a.q.futur', 3, 1), 'ok', 'match à venir : pronostic modifié');
select is((select home_score || '-' || away_score from pronos.predictions
            where question_id = tests.id('a.q.futur') and user_id = tests.id('a.m1')), '3-1',
  'modification : une seule ligne, valeur remplacée');
select is((select count(*)::int from pronos.participants where user_id = tests.id('a.m1')), 1,
  'participation créée au premier pronostic');
select is(tests.save('a.q.passe', 1, 0), 'erreur : Pronostics clos pour cette question.', 'match commencé : refusé');
select is(tests.save('a.q.reporte', 1, 0), 'erreur : Pronostics clos pour cette question.', 'match reporté : refusé');
select is(tests.save('a.q.inconnu', 1, 0), 'erreur : Affiche pas encore connue.', 'affiche inconnue : refusé');
select is(tests.save('a.q.vainq', null, null, 'a.c.esp'), 'ok', 'question à choix : enregistrée');
select is(tests.save('a.q.vainq', null, null, 'b.c.fri'), 'erreur : Réponse invalide.', 'choix d''une autre question : refusé');
select is(tests.save('a.q.vainq', 1, 0), 'erreur : Réponse invalide.', 'valeur d''un autre type : refusée');
select is(tests.save('a.q.futur', 100, 0), 'erreur : Réponse invalide.', 'score hors bornes : refusé');
select is(tests.save('a.q.draft', null, null, null, null, true), 'erreur : Question introuvable.', 'brouillon : refusé comme introuvable');
select is(tests.save('a.q.fini', null, null, null, null, true), 'erreur : Concours terminé.', 'concours terminé : refusé');
select is(tests.save('b.q.ouinon', null, null, null, null, true), 'erreur : Question introuvable.',
  'question du CSE B : même refus qu''une question inexistante');
select is((select count(*)::int from pronos.predictions where question_id = tests.id('a.q.passe') and user_id = tests.id('a.m1')), 0,
  'aucun pronostic enregistré après le coup d''envoi');
select tests.logout();

select tests.login_as('a.admin');
select is(tests.save('a.q.futur', 1, 1), 'erreur : Participation suspendue par l''organisateur.', 'participant exclu : refusé');
select tests.logout();

select tests.login_as('b.m1');
select is(tests.save('b.q.ouinon', null, null, null, null, false), 'ok', 'membre B : question oui/non enregistrée');
select is(tests.save('b.q.nombre', null, null, null, 7), 'erreur : Pronostics clos pour cette question.',
  'question libre après sa date de verrouillage : refusée');
select is((select number_value from pronos.predictions where question_id = tests.id('b.q.nombre')), 42::numeric,
  'valeur verrouillée inchangée');
select tests.logout();

-- =============================================================================
-- 6. Pronostics des autres : invisibles avant le verrouillage
-- =============================================================================
select tests.login_as('a.m1');
select is((select count(*)::int from pronos.predictions where user_id = tests.id('a.m2') and question_id = tests.id('a.q.futur')), 0,
  'membre A : pronostic d''un collègue invisible avant le coup d''envoi');
select is((select count(*)::int from pronos.predictions where user_id = tests.id('a.m2') and question_id = tests.id('a.q.passe')), 1,
  'membre A : pronostic d''un collègue visible après le coup d''envoi');
select tests.logout();

select tests.login_as('a.admin');
select is((select count(*)::int from pronos.predictions where question_id = tests.id('a.q.futur') and user_id <> tests.id('a.admin')), 0,
  'admin A : pas de passe-droit avant le coup d''envoi');
select tests.logout();

select tests.login_as('a.m2');
select is((select count(*)::int from pronos.predictions where user_id = tests.id('a.m2')), 2,
  'membre : voit toujours ses propres pronostics');
select tests.logout();

-- =============================================================================
-- 7. Module suspendu : plus rien de visible ni d'enregistrable
-- =============================================================================
update platform.org_modules set disabled_at = now() where org_id = tests.id('a.org') and module = 'pronos';
select tests.login_as('a.m1');
select is((select count(*)::int from pronos.contests), 0, 'PRONOS suspendu sur A : aucun concours visible');
select is((select count(*)::int from pronos.predictions), 0, 'PRONOS suspendu sur A : aucun pronostic visible, même les siens');
select is((select count(*)::int from pronos.matches), 0, 'PRONOS suspendu sur A : catalogue invisible');
select is(tests.save('a.q.vainq', null, null, 'a.c.fra'), 'erreur : Module indisponible.', 'PRONOS suspendu sur A : enregistrement refusé');
select tests.logout();
select tests.login_as('b.m1');
select is((select count(*)::int from pronos.contests), 1, 'CSE B non concerné par la suspension de A');
select tests.logout();

select * from finish();
rollback;
