-- =============================================================================
-- PRONOS P1 — Schéma pronos : droits (liste fermée), isolation entre CSE,
-- module suspendu, verrouillage côté serveur, règlement versionné et acceptation,
-- visibilité des pronostics (membre, admin, super-admin), anonymisation au départ.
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
  (tests.new_id('a.sansreg'), tests.id('a.org'), 'quotidien', null,          'Sans règlement', 'ouvert', now() + interval '30 days', now() + interval '31 days'),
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
  (tests.new_id('b.q.choix'),   tests.id('b.org'), tests.id('b.daily'), 'choix',   null, null, 'Menu ?',       now() + interval '5 days'),
  (tests.new_id('a.q.sansreg'), tests.id('a.org'), tests.id('a.sansreg'), 'oui_non', null, null, 'Sans règlement ?', now() + interval '5 days');

-- Règlements (version 1) ; a.sansreg n'en a pas.
insert into pronos.contest_rules (contest_id, org_id, version, body)
select tests.id(c), tests.id(o), 1, 'Règlement v1 de ' || c
  from (values ('a.cdm', 'a.org'), ('a.draft', 'a.org'), ('a.fini', 'a.org'), ('b.daily', 'b.org')) as v (c, o);

insert into pronos.question_choices (id, org_id, question_id, label, team_id) values
  (tests.new_id('a.c.fra'), tests.id('a.org'), tests.id('a.q.vainq'), 'France',  tests.id('fra')),
  (tests.new_id('a.c.esp'), tests.id('a.org'), tests.id('a.q.vainq'), 'Espagne', tests.id('esp')),
  (tests.new_id('b.c.fri'), tests.id('b.org'), tests.id('b.q.choix'), 'Frites',  null);

-- Pronostics déjà saisis : a.m2 sur le match à venir, le match commencé (3 points
-- déjà calculés) et le match reporté ; b.m1 sur la question « nombre » (verrouillée).
-- a.admin est exclu du concours A. a.m2 et b.m1 ont accepté la version 1 du règlement.
insert into pronos.participants (id, contest_id, org_id, user_id, excluded_at) values
  (tests.new_id('p.a.m2'),    tests.id('a.cdm'),   tests.id('a.org'), tests.id('a.m2'),    null),
  (tests.new_id('p.a.admin'), tests.id('a.cdm'),   tests.id('a.org'), tests.id('a.admin'), now()),
  (tests.new_id('p.b.m1'),    tests.id('b.daily'), tests.id('b.org'), tests.id('b.m1'),    null);
insert into pronos.rule_acceptances (participant_id, contest_id, org_id, version) values
  (tests.id('p.a.m2'),    tests.id('a.cdm'),   tests.id('a.org'), 1),
  (tests.id('p.b.m1'),    tests.id('b.daily'), tests.id('b.org'), 1);
insert into pronos.predictions (org_id, contest_id, question_id, participant_id, home_score, away_score, number_value, points) values
  (tests.id('a.org'), tests.id('a.cdm'),   tests.id('a.q.futur'),  tests.id('p.a.m2'), 2, 1, null, null),
  (tests.id('a.org'), tests.id('a.cdm'),   tests.id('a.q.passe'),  tests.id('p.a.m2'), 0, 0, null, 3),
  (tests.id('a.org'), tests.id('a.cdm'),   tests.id('a.q.reporte'), tests.id('p.a.m2'), 1, 1, null, null),
  (tests.id('b.org'), tests.id('b.daily'), tests.id('b.q.nombre'), tests.id('p.b.m1'), null, null, 42, null);

-- Outils : appel de save_prediction, résultat « ok » ou « erreur : <message> ».
-- p_rules : version du règlement acceptée (fenêtre « Je participe »).
create function tests.save(p_question text, p_home int default null, p_away int default null,
                           p_choice text default null, p_number numeric default null, p_bool boolean default null,
                           p_rules int default null)
returns text
language plpgsql as $$
begin
  perform pronos.save_prediction(tests.id(p_question), p_home::smallint, p_away::smallint,
                                 case when p_choice is null then null else tests.id(p_choice) end, p_number, p_bool, p_rules);
  return 'ok';
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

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
                                  'question_choices', 'contest_rules', 'participants', 'rule_acceptances',
                                  'predictions', 'standings', 'leagues', 'league_members']::name[],
  'pronos : catalogue (4), concours, questions, choix, règlements, participants, acceptations, pronostics, classement (P2), ligues et leurs membres (P8), et aucune autre');
select tables_are('pronos_private', array['recompute_queue']::name[], 'pronos_private : file de recalcul (P2), et aucune autre');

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
  array['pronos.add_league_members', 'pronos.add_qualifier_question', 'pronos.add_question', 'pronos.cancel_question',
        'pronos.create_contest', 'pronos.create_league', 'pronos.delete_league', 'pronos.delete_question', 'pronos.league_standings', 'pronos.publish_rules', 'pronos.question_prediction_counts', 'pronos.remove_league_member',
        'pronos.rename_league', 'pronos.reset_league', 'pronos.resolve_question', 'pronos.save_prediction', 'pronos.set_contest_status', 'pronos.set_match_kickoff', 'pronos.set_match_result', 'pronos.set_match_score',
        'pronos.set_match_teams', 'pronos.set_participant_excluded', 'pronos.sync_contest_matches', 'pronos.update_contest', 'pronos.update_question',
        'pronos_private.in_my_org', 'pronos_private.is_league_member', 'pronos_private.question_closed',
        'pronos_private.question_lock_at', 'pronos_private.question_revealed'],
  'authenticated : save_prediction, question_prediction_counts, les 19 fonctions admin (P3, P7 et ligues P8, admin du CSE vérifié dedans), le classement d''une ligue (P8), les 3 fonctions Éditeur (P6, super-admin vérifié dedans) et les 5 aides RLS, rien d''autre');
select is(tests.pronos_functions('service_role'), '{}'::text[], 'service_role : aucune fonction de pronos (P1)');

select is(
  (select coalesce(array_agg(n.nspname || '.' || p.proname order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('pronos', 'pronos_private')
      and not (p.prosecdef and p.proconfig = array['search_path=""'])),
  '{}'::text[], 'toutes les fonctions de pronos : security definer, search_path vide');

-- Le socle n'a pas bougé : mêmes listes fermées qu'avant PRONOS.
select is(tests.executable_functions('service_role'),
  array['platform.can_access_platform', 'platform.can_join', 'platform.count_join_attempts', 'platform.invite_admin', 'platform.record_join_attempt', 'platform.set_org_module'],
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
select throws_ok(format($$insert into pronos.predictions (org_id, contest_id, question_id, participant_id, choice_id)
                          values (%L, %L, %L, %L, %L)$$, tests.id('b.org'), tests.id('b.daily'), tests.id('b.q.choix'),
                          tests.id('p.b.m1'), tests.id('a.c.fra')),
  '23503', null, 'pronostic avec le choix d''une autre question : refusé');
select throws_ok(format($$insert into pronos.predictions (org_id, contest_id, question_id, participant_id, bool_value)
                          values (%L, %L, %L, %L, true)$$, tests.id('a.org'), tests.id('a.cdm'), tests.id('a.q.vainq'), gen_random_uuid()),
  '23503', null, 'pronostic sans participation : refusé');
select throws_ok(format($$insert into pronos.predictions (org_id, contest_id, question_id, participant_id, bool_value)
                          values (%L, %L, %L, %L, true)$$, tests.id('b.org'), tests.id('b.daily'), tests.id('b.q.ouinon'), tests.id('p.a.m2')),
  '23503', null, 'pronostic au nom d''un participant d''un autre concours (autre CSE) : refusé');
select throws_ok(format($$insert into pronos.rule_acceptances (participant_id, contest_id, org_id, version)
                          values (%L, %L, %L, 1)$$, tests.id('p.a.admin'), tests.id('b.daily'), tests.id('b.org')),
  '23503', null, 'acceptation du règlement d''un autre CSE : refusée');
select throws_ok(format($$insert into pronos.predictions (org_id, contest_id, question_id, participant_id, number_value)
                          values (%L, %L, %L, %L, 'NaN')$$, tests.id('b.org'), tests.id('b.daily'), tests.id('b.q.nombre'), tests.id('p.b.m1')),
  '23514', null, 'base : number_value NaN refusé, même sans passer par la fonction');
select throws_ok(format($$update pronos.questions set answer_number = 'Infinity' where id = %L$$, tests.id('b.q.nombre')),
  '23514', null, 'base : answer_number infini refusé');
select throws_ok(format($$update pronos.questions set answer_number = -1000000001 where id = %L$$, tests.id('b.q.nombre')),
  '23514', null, 'base : answer_number hors bornes refusé');
select throws_ok(format($$insert into pronos.contests (org_id, kind, title, closes_at, resolves_at)
                          values (%L, 'evenement', 'x', now() + interval '1 day', now() + interval '2 days')$$, tests.id('a.org')),
  '23514', null, 'grand événement sans compétition du catalogue : refusé');

-- =============================================================================
-- 3. Isolation entre CSE
-- =============================================================================
select is(tests.pronos_tables_with_rows_of(tests.id('a.org')),
  array['contest_rules', 'contests', 'participants', 'predictions', 'question_choices', 'questions', 'rule_acceptances'],
  'jeu d''essai : le CSE A a des lignes dans chaque table de CSE');

select tests.login_as('a.m1');
select is(tests.pronos_tables_with_rows_of(tests.id('b.org')), '{}'::text[], 'membre A : aucune ligne du CSE B, dans aucune table');
select is((select array_agg(title order by title) from pronos.contests), array['Concours A', 'Saison finie', 'Sans règlement'],
  'membre A : concours ouverts et terminés de son CSE, pas le brouillon');
select is((select count(*)::int from pronos.questions where contest_id = tests.id('a.draft')), 0,
  'membre A : aucune question d''un brouillon');
select is((select count(*)::int from pronos.matches where competition_id in (tests.id('cup'), tests.id('cup2'))), 5,
  'membre A : lit le catalogue (PRONOS actif)');
select tests.logout();

select tests.login_as('a.admin');
select is((select count(*)::int from pronos.contests), 4, 'admin A : voit aussi le brouillon de son CSE');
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
select is((select count(distinct org_id)::int from pronos.contests where org_id in (tests.id('a.org'), tests.id('b.org'))), 2,
  'super-admin : voit les deux CSE (comme le socle)');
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
select throws_ok(format($$insert into pronos.predictions (org_id, contest_id, question_id, participant_id, home_score, away_score)
                          values (%L, %L, %L, %L, 1, 0)$$, tests.id('a.org'), tests.id('a.cdm'), tests.id('a.q.futur'), tests.id('p.a.m2')),
  '42501', null, 'membre A : aucune insertion directe de pronostic');
select throws_ok($$update pronos.predictions set home_score = 5$$, '42501', null, 'membre A : aucune modification directe');
select throws_ok($$delete from pronos.predictions$$, '42501', null, 'membre A : aucune suppression directe');
select throws_ok($$update pronos.matches set home_score = 3, away_score = 0$$, '42501', null, 'membre A : catalogue non modifiable');
select tests.logout();
select tests.login_as('a.admin');
select throws_ok($$update pronos.contests set points_exact = 50$$, '42501', null, 'admin A : barème non modifiable en direct');
select tests.logout();

-- =============================================================================
-- 5. Enregistrer un pronostic : inscription explicite, verrouillage côté serveur
-- =============================================================================
select tests.login_as('a.m1');
select is(tests.save('a.q.futur', 2, 2), 'erreur : Acceptation du règlement requise.',
  'premier pronostic sans accepter le règlement : refusé');
select is((select count(*)::int from pronos.participants where user_id = tests.id('a.m1')), 0,
  'refus : aucune participation créée');
select is(tests.save('a.q.futur', 2, 2, null, null, null, 7), 'erreur : Acceptation du règlement requise.',
  'acceptation d''une version qui n''existe pas : refusée');
select is(tests.save('a.q.futur', 2, 2, null, null, null, 1), 'ok', 'premier pronostic avec acceptation de la version 1 : enregistré');
select is((select count(*)::int from pronos.participants where user_id = tests.id('a.m1')), 1,
  'participation créée au premier pronostic');
select is((select array_agg(a.version) from pronos.rule_acceptances a join pronos.participants p on p.id = a.participant_id
            where p.user_id = tests.id('a.m1')), array[1], 'acceptation de la version 1 enregistrée, avec sa date');
select is(tests.save('a.q.futur', 3, 1), 'ok', 'pronostic modifié (règlement déjà accepté)');
select is((select pr.home_score || '-' || pr.away_score from pronos.predictions pr join pronos.participants p on p.id = pr.participant_id
            where pr.question_id = tests.id('a.q.futur') and p.user_id = tests.id('a.m1')), '3-1',
  'modification : une seule ligne, valeur remplacée');
select is(tests.save('a.q.passe', 1, 0), 'erreur : Pronostics clos pour cette question.', 'match commencé : refusé');
select is(tests.save('a.q.reporte', 1, 0), 'erreur : Pronostics clos pour cette question.', 'match reporté : refusé');
select is(tests.save('a.q.inconnu', 1, 0), 'erreur : Affiche pas encore connue.', 'affiche inconnue : refusé');
select is(tests.save('a.q.vainq', null, null, 'a.c.esp'), 'ok', 'question à choix : enregistrée');
select is(tests.save('a.q.vainq', null, null, 'b.c.fri'), 'erreur : Réponse invalide.', 'choix d''une autre question : refusé');
select is(tests.save('a.q.vainq', 1, 0), 'erreur : Réponse invalide.', 'valeur d''un autre type : refusée');
select is(tests.save('a.q.futur', 100, 0), 'erreur : Réponse invalide.', 'score hors bornes : refusé');
select is(tests.save('a.q.draft', null, null, null, null, true, 1), 'erreur : Question introuvable.', 'brouillon : refusé comme introuvable');
select is(tests.save('a.q.fini', null, null, null, null, true, 1), 'erreur : Concours terminé.', 'concours terminé : refusé');
select is(tests.save('a.q.sansreg', null, null, null, null, true, 1), 'erreur : Règlement pas encore publié.',
  'concours sans règlement : aucune participation possible');
select is(tests.save('b.q.ouinon', null, null, null, null, true, 1), 'erreur : Question introuvable.',
  'question du CSE B : même refus qu''une question inexistante');
select is((select count(*)::int from pronos.predictions pr join pronos.participants p on p.id = pr.participant_id
            where pr.question_id = tests.id('a.q.passe') and p.user_id = tests.id('a.m1')), 0,
  'aucun pronostic enregistré après le coup d''envoi');
select tests.logout();

-- Nouvelle version du règlement : nouvelle acceptation exigée.
insert into pronos.contest_rules (contest_id, org_id, version, body)
  values (tests.id('a.cdm'), tests.id('a.org'), 2, 'Règlement v2');
select tests.login_as('a.m1');
select is(tests.save('a.q.futur', 1, 0), 'erreur : Acceptation du règlement requise.',
  'nouvelle version du règlement : pronostic refusé sans nouvelle acceptation');
select is(tests.save('a.q.futur', 1, 0, null, null, null, 1), 'erreur : Acceptation du règlement requise.',
  'nouvelle version : accepter l''ancienne ne suffit pas');
select is(tests.save('a.q.futur', 1, 0, null, null, null, 2), 'ok', 'nouvelle version acceptée : pronostic enregistré');
select is((select array_agg(a.version order by a.version) from pronos.rule_acceptances a
             join pronos.participants p on p.id = a.participant_id where p.user_id = tests.id('a.m1')), array[1, 2],
  'les deux acceptations sont gardées (preuve)');
select tests.logout();

select tests.login_as('a.admin');
select is(tests.save('a.q.futur', 1, 1, null, null, null, 2), 'erreur : Participation suspendue par l''organisateur.', 'participant exclu : refusé');
select tests.logout();

select tests.login_as('b.m1');
select is(tests.save('b.q.ouinon', null, null, null, null, false), 'ok', 'membre B (règlement déjà accepté) : question oui/non enregistrée');
select is(tests.save('b.q.nombre', null, null, null, 7), 'erreur : Pronostics clos pour cette question.',
  'question libre après sa date de verrouillage : refusée');
select tests.logout();
-- Nombres : NaN, ±Infinity et valeurs hors bornes refusés (question « nombre » ouverte du CSE B).
insert into pronos.questions (id, org_id, contest_id, kind, label, locks_at)
  values (tests.new_id('b.q.nombre2'), tests.id('b.org'), tests.id('b.daily'), 'nombre', 'Combien encore ?', now() + interval '5 days');
select tests.login_as('b.m1');
select is(tests.save('b.q.nombre2', null, null, null, 'NaN'::numeric), 'erreur : Réponse invalide.', 'nombre : NaN refusé');
select is(tests.save('b.q.nombre2', null, null, null, 'Infinity'::numeric), 'erreur : Réponse invalide.', 'nombre : +Infinity refusé');
select is(tests.save('b.q.nombre2', null, null, null, '-Infinity'::numeric), 'erreur : Réponse invalide.', 'nombre : -Infinity refusé');
select is(tests.save('b.q.nombre2', null, null, null, 1000000001), 'erreur : Réponse invalide.', 'nombre : hors bornes refusé');
select is(tests.save('b.q.nombre2', null, null, null, -12.5), 'ok', 'nombre : valeur raisonnable acceptée');
select is((select number_value from pronos.predictions where question_id = tests.id('b.q.nombre')), 42::numeric,
  'valeur verrouillée inchangée');
select tests.logout();

-- =============================================================================
-- 6. Contenu des pronostics des autres : invisible avant le verrouillage pour
--    TOUT LE MONDE (membre, admin du CSE, super-admin) ; seul le nombre est visible
-- =============================================================================
select tests.login_as('a.m1');
select is((select count(*)::int from pronos.predictions where participant_id = tests.id('p.a.m2') and question_id = tests.id('a.q.futur')), 0,
  'membre : contenu du pronostic d''un collègue invisible avant le coup d''envoi');
select is((select count(*)::int from pronos.predictions where participant_id = tests.id('p.a.m2') and question_id = tests.id('a.q.passe')), 1,
  'membre : contenu du pronostic d''un collègue visible après le coup d''envoi');
select is((select predictions from pronos.question_prediction_counts(tests.id('a.cdm')) where question_id = tests.id('a.q.futur')), 2,
  'membre : nombre de pronostics visible avant le coup d''envoi (2)');
select tests.logout();

select tests.login_as('a.admin');
select is((select count(*)::int from pronos.predictions pr where pr.question_id = tests.id('a.q.futur')), 0,
  'admin du CSE : aucun contenu avant le coup d''envoi');
select is((select predictions from pronos.question_prediction_counts(tests.id('a.cdm')) where question_id = tests.id('a.q.futur')), 2,
  'admin du CSE : nombre seulement');
select tests.logout();

select tests.login_as('super');
select is((select count(*)::int from pronos.predictions pr where pr.question_id = tests.id('a.q.futur')), 0,
  'super-admin : aucun contenu avant le coup d''envoi');
select is((select count(*)::int from pronos.predictions pr where pr.question_id = tests.id('a.q.passe')), 1,
  'super-admin : contenu visible après le coup d''envoi');
select is((select predictions from pronos.question_prediction_counts(tests.id('a.cdm')) where question_id = tests.id('a.q.futur')), 2,
  'super-admin : nombre seulement');
select tests.logout();

select tests.login_as('b.m1');
select is((select count(*)::int from pronos.question_prediction_counts(tests.id('a.cdm'))), 0,
  'membre B : aucun nombre pour un concours du CSE A');
select tests.logout();
select tests.login_as('a.m1');
select is((select count(*)::int from pronos.question_prediction_counts(tests.id('a.draft'))), 0,
  'membre A : aucun nombre pour un brouillon');
select tests.logout();

select tests.login_as('a.m2');
select is((select count(*)::int from pronos.predictions where participant_id = tests.id('p.a.m2')), 3,
  'membre : voit toujours le contenu de ses propres pronostics, même non révélés');
select tests.logout();

-- =============================================================================
-- 6 bis. Saisie close ≠ contenu révélé ; révélation persistée et irréversible
-- =============================================================================
-- Match reporté : saisie refusée (section 5) ET contenu masqué.
select tests.login_as('a.m1');
select is((select count(*)::int from pronos.predictions where question_id = tests.id('a.q.reporte')), 0,
  'match reporté : contenu des autres masqué');
select tests.logout();
select is(pronos_private.question_closed(tests.id('a.q.reporte')), true, 'match reporté : saisie close');
select is(pronos_private.question_revealed(tests.id('a.q.reporte')), false, 'match reporté : non révélé');

-- Reprogrammé avant révélation : la saisie rouvre, le contenu reste masqué.
update pronos.matches set status = 'prevu', kickoff_at = now() + interval '3 days' where id = tests.id('m.reporte');
select is((select revealed_at from pronos.questions where id = tests.id('a.q.reporte')), null::timestamptz,
  'reprogrammé avant révélation : rien de persisté');
select tests.login_as('a.m1');
select is(tests.save('a.q.reporte', 2, 0), 'ok', 'reprogrammé avant révélation : la saisie rouvre');
select is((select count(*)::int from pronos.predictions pr join pronos.participants p on p.id = pr.participant_id
            where pr.question_id = tests.id('a.q.reporte') and p.user_id is distinct from tests.id('a.m1')), 0,
  'reprogrammé avant révélation : contenu des autres toujours masqué');
select tests.logout();

-- Coup d'envoi déplacé dans le futur APRÈS révélation : saisie toujours refusée, contenu toujours visible.
update pronos.matches set status = 'prevu', kickoff_at = now() + interval '1 day' where id = tests.id('m.passe');
select isnt((select revealed_at from pronos.questions where id = tests.id('a.q.passe')), null::timestamptz,
  'match révélé puis déplacé : révélation persistée (revealed_at)');
select tests.login_as('a.m1');
select is(tests.save('a.q.passe', 1, 0), 'erreur : Pronostics clos pour cette question.',
  'match révélé puis déplacé dans le futur : saisie toujours refusée');
select is((select count(*)::int from pronos.predictions where participant_id = tests.id('p.a.m2') and question_id = tests.id('a.q.passe')), 1,
  'match révélé puis déplacé dans le futur : contenu toujours visible');
select tests.logout();

-- Question libre révélée puis locks_at repoussé : même garantie.
update pronos.questions set locks_at = now() + interval '1 day' where id = tests.id('b.q.nombre');
select isnt((select revealed_at from pronos.questions where id = tests.id('b.q.nombre')), null::timestamptz,
  'question libre révélée puis repoussée : révélation persistée');
select tests.login_as('b.m1');
select is(tests.save('b.q.nombre', null, null, null, 8), 'erreur : Pronostics clos pour cette question.',
  'question libre révélée puis repoussée : saisie toujours refusée');
select tests.logout();
select tests.login_as('b.m2');
select is((select count(*)::int from pronos.predictions where question_id = tests.id('b.q.nombre')), 1,
  'question libre révélée puis repoussée : contenu toujours visible');
select tests.logout();

-- revealed_at ne s'efface jamais.
update pronos.questions set revealed_at = null where id = tests.id('a.q.passe');
select isnt((select revealed_at from pronos.questions where id = tests.id('a.q.passe')), null::timestamptz,
  'revealed_at ne peut pas être effacé');

-- =============================================================================
-- 7. Départ d'un membre : participation et pronostics gardés, anonymisés
-- =============================================================================
select is((select sum(points)::int from pronos.predictions where participant_id = tests.id('p.a.m2')), 3,
  'avant le départ : 3 points pour le participant');
select tests.login_as('a.admin');
select lives_ok($$select platform.remove_member(tests.id('a.m2'))$$, 'admin A retire a.m2 du CSE (remove_member du socle)');
select tests.logout();
select is((select user_id from pronos.participants where id = tests.id('p.a.m2')), null::uuid,
  'participation gardée, user_id à null (anonymisée)');
select is((select org_id from pronos.participants where id = tests.id('p.a.m2')), tests.id('a.org'),
  'participation anonymisée : garde son org_id');
select is((select count(*)::int from pronos.participants where user_id = tests.id('a.m2')), 0,
  'plus aucun lien vers le compte parti');
select is((select count(*)::int from pronos.predictions where participant_id = tests.id('p.a.m2')), 3,
  'pronostics gardés');
select is((select sum(points)::int from pronos.predictions where participant_id = tests.id('p.a.m2')), 3,
  'points inchangés : le classement ne change pas rétroactivement');
select is((select count(*)::int from pronos.rule_acceptances where participant_id = tests.id('p.a.m2')), 1,
  'preuve d''acceptation gardée');
select tests.login_as('a.m1');
select is((select count(*)::int from pronos.participants where id = tests.id('p.a.m2') and user_id is null), 1,
  'membre A : voit l''ancien participant anonyme');
select tests.logout();
select tests.login_as('b.m1');
select is(tests.pronos_tables_with_rows_of(tests.id('a.org')), '{}'::text[], 'après anonymisation : isolation intacte (B ne voit rien de A)');
select tests.logout();

-- =============================================================================
-- 8. Module suspendu : plus rien de visible ni d'enregistrable
-- =============================================================================
update platform.org_modules set disabled_at = now() where org_id = tests.id('a.org') and module = 'pronos';
select tests.login_as('a.m1');
select is((select count(*)::int from pronos.contests), 0, 'PRONOS suspendu sur A : aucun concours visible');
select is((select count(*)::int from pronos.predictions), 0, 'PRONOS suspendu sur A : aucun pronostic visible, même les siens');
select is((select count(*)::int from pronos.matches), 0, 'PRONOS suspendu sur A : catalogue invisible');
select is(tests.save('a.q.vainq', null, null, 'a.c.fra', null, null, 2), 'erreur : Module indisponible.', 'PRONOS suspendu sur A : enregistrement refusé');
select tests.logout();
select tests.login_as('b.m1');
select is((select count(*)::int from pronos.contests), 1, 'CSE B non concerné par la suspension de A');
select tests.logout();

select * from finish();
rollback;
