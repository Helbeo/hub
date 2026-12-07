-- =============================================================================
-- PRONOS P8 — Mini-ligues gérées par l'admin du CSE : droits, règles, visibilité
-- (membres et admin seulement), isolation totale entre CSE et entre concours,
-- limites, journal. Transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

insert into platform.org_modules (org_id, module) values (tests.id('b.org'), 'pronos');

insert into pronos.contests (id, org_id, kind, title, status, closes_at, resolves_at) values
  (tests.new_id('a.c'),   tests.id('a.org'), 'quotidien', 'Concours A',     'ouvert',  now() + interval '30 days', now() + interval '31 days'),
  (tests.new_id('a.c2'),  tests.id('a.org'), 'quotidien', 'Autre concours', 'ouvert',  now() + interval '30 days', now() + interval '31 days'),
  (tests.new_id('a.fin'), tests.id('a.org'), 'quotidien', 'Concours fini',  'termine', now() + interval '30 days', now() + interval '31 days'),
  (tests.new_id('b.c'),   tests.id('b.org'), 'quotidien', 'Concours B',     'ouvert',  now() + interval '30 days', now() + interval '31 days');
insert into pronos.participants (id, contest_id, org_id, user_id, excluded_at) values
  (tests.new_id('a.p1'),  tests.id('a.c'),  tests.id('a.org'), tests.id('a.m1'),    null),
  (tests.new_id('a.p2'),  tests.id('a.c'),  tests.id('a.org'), tests.id('a.m2'),    null),
  (tests.new_id('a.p3'),  tests.id('a.c'),  tests.id('a.org'), tests.id('a.admin'), now()),
  (tests.new_id('a2.p1'), tests.id('a.c2'), tests.id('a.org'), tests.id('a.m1'),    null),
  (tests.new_id('b.p1'),  tests.id('b.c'),  tests.id('b.org'), tests.id('b.m1'),    null);
insert into pronos.leagues (id, org_id, contest_id, name) values
  (tests.new_id('b.l'), tests.id('b.org'), tests.id('b.c'), 'Ligue B');
insert into pronos.league_members (league_id, participant_id, contest_id, org_id) values
  (tests.id('b.l'), tests.id('b.p1'), tests.id('b.c'), tests.id('b.org'));

create function tests.try(p_sql text) returns text
language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;
-- Ligue créée par l'admin de A (id gardé sous la clé a.l).
create table tests.league_ids (key text primary key, id uuid);
grant all on tests.league_ids to authenticated;
create function tests.league(p_key text) returns uuid
language sql stable as $$ select id from tests.league_ids where key = p_key $$;
grant execute on all functions in schema tests to anon, authenticated;

-- =============================================================================
-- 1. Droits : seul l'admin du CSE crée et gère
-- =============================================================================
select tests.login_anon();
select throws_ok(format($$select pronos.create_league(%L, 'x')$$, tests.id('a.c')), '42501', null, 'visiteur : non appelable');
select throws_ok('select count(*) from pronos.leagues', '42501', null, 'visiteur : aucune lecture des ligues');
select tests.logout();

select tests.login_as('a.m1');
select is(tests.try(format($$select pronos.create_league(%L, 'Ma ligue')$$, tests.id('a.c'))),
  'erreur : Action réservée aux admins du CSE.', 'salarié : ne crée pas de ligue');
select throws_ok(format($$insert into pronos.leagues (org_id, contest_id, name) values (%L, %L, 'x')$$,
                        tests.id('a.org'), tests.id('a.c')), '42501', null, 'salarié : aucune écriture directe');
select tests.logout();

select tests.login_as('b.admin');
select is(tests.try(format($$select pronos.create_league(%L, 'Intrus')$$, tests.id('a.c'))),
  'erreur : Concours introuvable.', 'admin d''un autre CSE : concours introuvable (aucune énumération)');
select tests.logout();

-- =============================================================================
-- 2. Création, nom, ajout de membres
-- =============================================================================
select tests.login_as('a.admin');
insert into tests.league_ids values ('a.l', pronos.create_league(tests.id('a.c'), '  Compta  '));
select is((select name from pronos.leagues where id = tests.league('a.l')), 'Compta', 'ligue créée, nom sans espaces de bord');
select is((select count(*)::int from pronos.league_members where league_id = tests.league('a.l')), 0, 'ligue créée vide');
select is(tests.try(format($$select pronos.create_league(%L, '   ')$$, tests.id('a.c'))),
  'erreur : Nom de ligue : 1 à 60 caractères.', 'nom vide : refusé');
select is(tests.try(format($$select pronos.create_league(%L, %L)$$, tests.id('a.c'), repeat('x', 61))),
  'erreur : Nom de ligue : 1 à 60 caractères.', 'nom de 61 caractères : refusé');
select is(tests.try(format($$select pronos.create_league(%L, 'Tard')$$, tests.id('a.fin'))),
  'erreur : Concours terminé.', 'concours terminé : pas de nouvelle ligue');

select is(pronos.add_league_members(tests.league('a.l'), array[tests.id('a.p1'), tests.id('a.p2'), tests.id('a.p1')]), 2,
  'deux participants ajoutés (doublon ignoré)');
select is(pronos.add_league_members(tests.league('a.l'), array[tests.id('a.p1')]), 0, 'déjà membre : ignoré');
select is(tests.try(format($$select pronos.add_league_members(%L, '{}')$$, tests.league('a.l'))),
  'erreur : Choisissez au moins un participant.', 'liste vide : refusée');
select is(tests.try(format($$select pronos.add_league_members(%L, array[%L]::uuid[])$$, tests.league('a.l'), tests.id('a.p3'))),
  'erreur : Participant introuvable dans ce concours.', 'participant exclu : refusé');
select is(tests.try(format($$select pronos.add_league_members(%L, array[%L]::uuid[])$$, tests.league('a.l'), tests.id('a2.p1'))),
  'erreur : Participant introuvable dans ce concours.', 'participant d''un autre concours du CSE : refusé');
select is(tests.try(format($$select pronos.add_league_members(%L, array[%L]::uuid[])$$, tests.league('a.l'), tests.id('b.p1'))),
  'erreur : Participant introuvable dans ce concours.', 'participant d''un autre CSE : refusé');

select lives_ok(format($$select pronos.rename_league(%L, 'Compta & RH')$$, tests.league('a.l')), 'renommage');
select is((select name from pronos.leagues where id = tests.league('a.l')), 'Compta & RH', 'nouveau nom enregistré');
insert into tests.league_ids values ('a.l2', pronos.create_league(tests.id('a.c'), 'Informatique'));
select is(pronos.add_league_members(tests.league('a.l2'), array[tests.id('a.p2')]), 1, 'seconde ligue, un membre');
select is((select count(*)::int from pronos.leagues), 2, 'admin : voit toutes les ligues de son CSE (et pas celle de B)');
select tests.logout();

-- =============================================================================
-- 3. Visibilité : membres seulement, jamais un autre CSE
-- =============================================================================
select tests.login_as('a.m1');
select is((select array_agg(name order by name) from pronos.leagues), array['Compta & RH'],
  'membre : voit seulement sa ligue');
select is((select count(*)::int from pronos.league_members), 2, 'membre : voit les membres de sa ligue seulement');
select tests.logout();

select tests.login_as('a.m2');
select is((select array_agg(name order by name) from pronos.leagues), array['Compta & RH', 'Informatique'],
  'membre de deux ligues : voit les deux');
select tests.logout();

select tests.login_as('b.m2');
select is((select count(*)::int from pronos.leagues), 0, 'membre de B hors ligue : rien');
select tests.logout();
select tests.login_as('b.m1');
select is((select array_agg(name) from pronos.leagues), array['Ligue B'], 'membre de B : sa ligue seulement');
select tests.logout();
select tests.login_as('b.admin');
select is((select array_agg(name) from pronos.leagues), array['Ligue B'], 'admin de B : aucune ligue de A');
select is((select count(*)::int from pronos.league_members where org_id = tests.id('a.org')), 0, 'admin de B : aucun membre de A');
select is(tests.try(format($$select pronos.rename_league(%L, 'Piraté')$$, tests.league('a.l'))),
  'erreur : Ligue introuvable.', 'admin de B : ne renomme pas une ligue de A');
select is(tests.try(format($$select pronos.add_league_members(%L, array[%L]::uuid[])$$, tests.league('a.l'), tests.id('b.p1'))),
  'erreur : Ligue introuvable.', 'admin de B : n''ajoute personne dans une ligue de A');
select is(tests.try(format($$select pronos.remove_league_member(%L, %L)$$, tests.league('a.l'), tests.id('a.p1'))),
  'erreur : Ligue introuvable.', 'admin de B : ne retire personne d''une ligue de A');
select is(tests.try(format($$select pronos.delete_league(%L)$$, tests.league('a.l'))),
  'erreur : Ligue introuvable.', 'admin de B : ne supprime pas une ligue de A');
select tests.logout();

select tests.login_as('super');
select is((select count(*)::int from pronos.leagues), 3, 'super-admin : voit toutes les ligues (comme les autres tables)');
select is(tests.try(format($$select pronos.delete_league(%L)$$, tests.league('a.l'))),
  'erreur : Action réservée aux admins du CSE.', 'super-admin : ne gère pas les ligues d''un CSE');
select tests.logout();

-- =============================================================================
-- 3 bis. Classement de la ligue et remise à zéro des points
-- =============================================================================
-- avant : verrouillée hier ; apres : verrouillée dans une heure (après la remise à zéro).
insert into pronos.questions (id, org_id, contest_id, kind, label, locks_at, status) values
  (tests.new_id('q.avant'), tests.id('a.org'), tests.id('a.c'), 'oui_non', 'Avant ?', now() - interval '1 day', 'resolue'),
  (tests.new_id('q.apres'), tests.id('a.org'), tests.id('a.c'), 'oui_non', 'Après ?', now() + interval '1 hour', 'ouverte');
insert into pronos.predictions (org_id, contest_id, question_id, participant_id, bool_value, points, is_exact, is_outcome) values
  (tests.id('a.org'), tests.id('a.c'), tests.id('q.avant'), tests.id('a.p1'), true,  3, true,  false),
  (tests.id('a.org'), tests.id('a.c'), tests.id('q.avant'), tests.id('a.p2'), false, 0, false, false),
  (tests.id('a.org'), tests.id('a.c'), tests.id('q.apres'), tests.id('a.p1'), true,  1, false, true),
  (tests.id('a.org'), tests.id('a.c'), tests.id('q.apres'), tests.id('a.p2'), true,  1, false, true);

select tests.login_as('a.m1');
select is((select array_agg(participant_id::text || ':' || points || ':' || rank order by rank)
             from pronos.league_standings(tests.league('a.l'))),
  array[tests.id('a.p1') || ':4:1', tests.id('a.p2') || ':1:2'], 'membre : classement de sa ligue (points du concours)');
select is((select count(*)::int from pronos.league_standings(tests.league('a.l2'))), 0, 'ligue dont on n''est pas membre : rien');
select is(tests.try(format($$select pronos.reset_league(%L)$$, tests.league('a.l'))),
  'erreur : Action réservée aux admins du CSE.', 'membre : ne remet pas les points à zéro');
select tests.logout();
select tests.login_as('b.admin');
select is((select count(*)::int from pronos.league_standings(tests.league('a.l'))), 0, 'admin de B : aucun classement d''une ligue de A');
select is(tests.try(format($$select pronos.reset_league(%L)$$, tests.league('a.l'))),
  'erreur : Ligue introuvable.', 'admin de B : ne remet pas à zéro une ligue de A');
select tests.logout();

select tests.login_as('a.admin');
select is((select count(*)::int from pronos.league_standings(tests.league('a.l'))), 2, 'admin : voit le classement des ligues de son CSE');
select lives_ok(format($$select pronos.reset_league(%L)$$, tests.league('a.l')), 'remise à zéro des points');
select is((select array_agg(points || ':' || rank order by participant_id) from pronos.league_standings(tests.league('a.l'))),
  array['1:1', '1:1'], 'après remise à zéro : seule la question verrouillée ensuite compte (égalité)');
select is((select array_agg(points || ':' || rank order by participant_id) from pronos.league_standings(tests.league('a.l2'))),
  array['1:1'], 'autre ligue : points du concours entiers (remise à zéro propre à la ligue)');
select tests.logout();

update pronos.participants set excluded_at = now() where id = tests.id('a.p2');
select tests.login_as('a.m1');
select is((select count(*)::int from pronos.league_standings(tests.league('a.l'))), 1, 'participant exclu : absent du classement de la ligue');
select tests.logout();
update pronos.participants set excluded_at = null where id = tests.id('a.p2');

-- Salarié : aucune gestion, même de sa propre ligue.
select tests.login_as('a.m1');
select is(tests.try(format($$select pronos.rename_league(%L, 'x')$$, tests.league('a.l'))),
  'erreur : Action réservée aux admins du CSE.', 'membre : ne renomme pas');
select is(tests.try(format($$select pronos.remove_league_member(%L, %L)$$, tests.league('a.l'), tests.id('a.p2'))),
  'erreur : Action réservée aux admins du CSE.', 'membre : ne retire personne');
select is(tests.try(format($$select pronos.delete_league(%L)$$, tests.league('a.l'))),
  'erreur : Action réservée aux admins du CSE.', 'membre : ne supprime pas');
select throws_ok(format($$delete from pronos.league_members where league_id = %L$$, tests.league('a.l')),
  '42501', null, 'membre : aucune suppression directe');
select tests.logout();

-- Module suspendu : plus rien de visible.
update platform.org_modules set disabled_at = now() where org_id = tests.id('a.org') and module = 'pronos';
select tests.login_as('a.m1');
select is((select count(*)::int from pronos.leagues), 0, 'module suspendu : ligues invisibles');
select tests.logout();
update platform.org_modules set disabled_at = null where org_id = tests.id('a.org') and module = 'pronos';

-- =============================================================================
-- 4. Clés étrangères composites (en postgres : même sans RLS, la base refuse)
-- =============================================================================
select throws_ok(format($$insert into pronos.leagues (org_id, contest_id, name) values (%L, %L, 'x')$$,
                        tests.id('b.org'), tests.id('a.c')),
  '23503', null, 'ligue rattachée au concours d''un autre CSE : refusée');
select throws_ok(format($$insert into pronos.league_members (league_id, participant_id, contest_id, org_id) values (%L, %L, %L, %L)$$,
                        tests.league('a.l'), tests.id('a2.p1'), tests.id('a.c'), tests.id('a.org')),
  '23503', null, 'membre participant d''un autre concours : refusé');
select throws_ok(format($$insert into pronos.league_members (league_id, participant_id, contest_id, org_id) values (%L, %L, %L, %L)$$,
                        tests.league('a.l'), tests.id('b.p1'), tests.id('b.c'), tests.id('b.org')),
  '23503', null, 'membre d''un autre CSE dans une ligue de A : refusé');

-- =============================================================================
-- 5. Retrait, limite de 200 membres, suppression, journal
-- =============================================================================
select tests.login_as('a.admin');
select lives_ok(format($$select pronos.remove_league_member(%L, %L)$$, tests.league('a.l'), tests.id('a.p2')), 'retrait d''un membre');
select is(tests.try(format($$select pronos.remove_league_member(%L, %L)$$, tests.league('a.l'), tests.id('a.p2'))),
  'erreur : Membre introuvable.', 'retrait d''un non-membre : refusé');
select tests.logout();
select tests.login_as('a.m2');
select is((select array_agg(name) from pronos.leagues), array['Informatique'], 'membre retiré : ne voit plus la ligue');
select tests.logout();

-- 200 participants de plus dans le concours A.
insert into auth.users (id, email)
  select gen_random_uuid(), 'x' || g || '@a.test' from generate_series(1, 200) g;
insert into platform.memberships (user_id, org_id, role, display_name)
  select u.id, tests.id('a.org'), 'member', u.email from auth.users u where u.email like 'x%@a.test';
insert into pronos.participants (contest_id, org_id, user_id)
  select tests.id('a.c'), tests.id('a.org'), u.id from auth.users u where u.email like 'x%@a.test';
create table tests.extra as
  select p.id from pronos.participants p join auth.users u on u.id = p.user_id where u.email like 'x%@a.test';
grant select on tests.extra to authenticated;

select tests.login_as('a.admin');
select is(tests.try(format($$select pronos.add_league_members(%L, array(select id from tests.extra))$$,
                           tests.league('a.l'))),
  'erreur : Une ligue compte au plus 200 membres.', '1 + 200 membres : refusé, rien d''ajouté');
select is((select count(*)::int from pronos.league_members where league_id = tests.league('a.l')), 1, 'refus : la ligue n''a pas changé');
select tests.logout();

select tests.login_as('a.admin');
select lives_ok(format($$select pronos.delete_league(%L)$$, tests.league('a.l2')), 'suppression d''une ligue');
select is((select count(*)::int from pronos.league_members where league_id = tests.league('a.l2')), 0, 'ses membres partent avec elle');
select tests.logout();

select is((select array_agg(action order by action) from platform.audit_log
            where org_id = tests.id('a.org') and action like 'pronos_%league%'),
  array['pronos_add_league_members', 'pronos_add_league_members', 'pronos_create_league', 'pronos_create_league',
        'pronos_delete_league', 'pronos_remove_league_member', 'pronos_rename_league', 'pronos_reset_league'],
  'journal : chaque action de l''admin, rien pour les refus');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('b.org') and action like 'pronos_%league%'), 0,
  'journal de B : intact');

-- Concours supprimé : ses ligues aussi.
delete from pronos.contests where id = tests.id('a.c');
select is((select count(*)::int from pronos.leagues where org_id = tests.id('a.org')), 0, 'concours supprimé : ligues supprimées');
select is((select count(*)::int from pronos.leagues where org_id = tests.id('b.org')), 1, 'ligue de B intacte');

select * from finish();
rollback;
