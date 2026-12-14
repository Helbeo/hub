-- =============================================================================
-- KOLLEX K2c — Lectures et vie du joueur (portage des tests Kollex 22_collection,
-- 24_badge_seen, 26_notifications_settings (partie notifications), 35_feedback,
-- 37_classements_bonus, 40_cse_activity).
-- Différence voulue : l'admin du CSE joue (classeur, classements).
-- CSE de jeu « g » : cartes tirables = T001 (Commune), T003 (Épique), T004 (Légendaire)
-- et CSE-01 (carte du CSE validée) ; T002 (Rare) est exclue. Autre CSE de jeu : « x ».
-- =============================================================================
begin;
set local app.fake_now = '2027-03-31 23:30:00+02';   -- 31 mars, 23 h 30 à Paris
\ir fixtures/platform.psql
\ir fixtures/kollex.psql
select tests.make_game_org('g');
select tests.make_game_org('x');
select no_plan();

insert into kollex.card_exclusions (org_id, card_id, excluded_by)
  values (tests.id('g.org'), tests.id('cat.rare'), tests.id('g.admin'));
insert into kollex.cards (id, org_id, number, name, category, abilities, rarity_id, status)
  values (tests.new_id('g.card'), tests.id('g.org'), 'CSE-01', 'Carte du CSE g', 'Outil', '[{},{}]', 1, 'validated');

-- =============================================================================
-- 1. Classeur (22_collection)
-- =============================================================================
select tests.give('g.p1', 'cat.common', 'g.p1.c1');
select tests.give('g.p1', 'g.card', 'g.p1.g1');

select tests.login_as('g.p1');
create temp table c0 on commit drop as select kollex.get_collection() as c;
grant select on c0 to authenticated;
select is((select (c ->> 'total_count')::int from c0), 4, 'classeur : les 4 cartes tirables du CSE');
select is((select (c ->> 'owned_count')::int from c0), 2, 'classeur : 2 cartes possédées');
select is((select c -> 'user' -> 'is_me' from c0), 'true'::jsonb, 'par défaut : mon classeur');
select is((select c -> 'user' ->> 'display_name' from c0), 'P1 g', 'nom affiché : celui du membre (socle)');
select is((select array_agg(x ->> 'number' order by ord) from c0, jsonb_array_elements(c -> 'cards') with ordinality as t(x, ord)),
  array['T001', 'T003', 'T004', 'CSE-01'], 'tri : catalogue puis cartes du CSE, par numéro');
select ok((select not (x ? 'name') and not (x ? 'image_path') from c0, jsonb_array_elements(c -> 'cards') x where x ->> 'number' = 'T003'),
  'carte manquante : ni nom ni image');
select is((select x ->> 'name' from c0, jsonb_array_elements(c -> 'cards') x where x ->> 'number' = 'T001'),
  'Commune du catalogue', 'carte possédée : nom transmis');
select ok((select (x ->> 'first_obtained_at') is not null from c0, jsonb_array_elements(c -> 'cards') x where x ->> 'number' = 'T001'),
  'carte possédée : date de première obtention');
select is((select x -> 'owned' from c0, jsonb_array_elements(c -> 'by_rarity') x where (x ->> 'rarity_id')::int = 1),
  '2'::jsonb, 'répartition par rareté : 2 Communes possédées (T001, CSE-01)');
select ok((select c::text from c0) !~* 'pity|without_epic|instance_id|from_owner', 'ni rattrapage ni historique des exemplaires');
select tests.logout();

-- Cartes exclues ou retirées déjà possédées : listées et comptées.
select tests.give('g.p1', 'cat.rare', 'g.p1.rare');
select tests.give('g.p1', 'cat.retired', 'g.p1.retired');
select tests.give('g.p1', 'cat.common', 'g.p1.c2');
select tests.login_as('g.p1');
select is((kollex.get_collection() ->> 'total_count')::int, 6, 'carte exclue et carte retirée possédées : ajoutées au classeur');
select is((kollex.get_collection() ->> 'owned_count')::int, 4, '4 cartes différentes possédées');
select is((select (x ->> 'copies')::int from jsonb_array_elements(kollex.get_collection() -> 'cards') x where x ->> 'number' = 'T001'),
  2, 'doublons : nombre d''exemplaires');
select tests.logout();

-- Classeur d'un collègue : même CSE, lecture seule.
select tests.login_as('g.p2');
select is((kollex.get_collection(tests.id('g.p1')) ->> 'owned_count')::int, 4, 'collègue : son classeur est lisible');
select is(kollex.get_collection(tests.id('g.p1')) -> 'user' -> 'is_me', 'false'::jsonb, 'collègue : ce n''est pas le mien');
select is((kollex.get_collection() ->> 'total_count')::int, 4, 'p2 : les cartes non tirables de p1 ne s''ajoutent pas à son classeur');
select throws_ok(format('select kollex.get_collection(%L)', tests.id('x.p1')), 'P0001', 'Ce joueur est introuvable.',
  'joueur d''un autre CSE : refusé');
select throws_ok(format('select kollex.get_collection(%L)', gen_random_uuid()), 'P0001', 'Ce joueur est introuvable.',
  'joueur inexistant : même message');
select tests.logout();

-- L'admin joue : il a son classeur, et lit celui des membres de son CSE.
select tests.login_as('g.admin');
select is((kollex.get_collection(tests.id('g.p1')) ->> 'owned_count')::int, 4, 'admin : classeur d''un membre de son CSE');
select is((kollex.get_collection() ->> 'owned_count')::int, 0, 'admin : il a son propre classeur (il joue)');
select tests.logout();

-- Module inactif, compte sans CSE, visiteur.
select tests.login_as('a.m1');
select throws_ok('select kollex.get_collection()', '42501', 'Module indisponible.', 'CSE sans Kollex : refusé');
select tests.logout();
select tests.login_as('nobody');
select throws_ok('select kollex.get_collection()', '42501', 'Module indisponible.', 'compte sans CSE : refusé');
select tests.logout();
select tests.login_anon();
select throws_ok('select kollex.get_collection()', '42501', null, 'visiteur : refusé');
select tests.logout();

-- =============================================================================
-- 2. Classements (37_classements_bonus) — bonus « rareté complétée » remis à 10
-- =============================================================================
delete from kollex.card_instances where org_id = tests.id('g.org');
delete from kollex.first_acquisitions where org_id = tests.id('g.org');
delete from kollex.bonus_points where org_id = tests.id('g.org');
delete from kollex.notifications where org_id = tests.id('g.org');
delete from kollex.card_exclusions where org_id = tests.id('g.org');
update kollex.cards set status = 'retired' where id = tests.id('g.card');
update kollex_private.game_config set value = '10' where key = 'rarity_complete_bonus_points';

select results_eq('select points from kollex.rarities order by id', array[1, 2, 4, 8, 15], 'barème 1 / 2 / 4 / 8 / 15');

-- Une Commune pour p1 (cadeau) : première obtention, Communes complétées (+10).
select tests.give('g.p1', 'cat.common', 'm.c1');
select is((select reason from kollex.first_acquisitions where user_id = tests.id('g.p1')), 'admin', 'première obtention : don');
select is((select points from kollex.bonus_points where user_id = tests.id('g.p1') and reason = 'rarity_completed'), 10, 'bonus de 10 points');
select is((select payload ->> 'rarity_name' from kollex.notifications where user_id = tests.id('g.p1') and type = 'rarity_completed'),
  'Commune', 'notification « Communes complétées »');

select tests.login_as('g.p2');
select is((select score from kollex.get_monthly_leaderboard() where user_id = tests.id('g.p1')), 11, 'ce mois-ci : Commune (1) + bonus (10)');
select is((select score from kollex.get_leaderboard() where user_id = tests.id('g.p1')), 11, 'général : Commune (1) + bonus (10)');
select is((select rank from kollex.get_leaderboard() where user_id = tests.id('g.p1')), 1, 'p1 premier');
select ok(exists (select 1 from kollex.get_monthly_leaderboard() where user_id = tests.id('g.admin')),
  'l''admin joue : il figure au classement');
select is((select count(*)::int from kollex.get_leaderboard()), 5, 'classement : les 5 membres du CSE');
select ok(not exists (select 1 from kollex.get_monthly_leaderboard() where org_id <> tests.id('g.org')),
  'classement du mois : seulement le CSE du joueur');
select ok(not exists (select 1 from kollex.get_leaderboard() where org_id <> tests.id('g.org')),
  'classement général : seulement le CSE du joueur');
select is((select rank from kollex.get_monthly_leaderboard() where user_id = tests.id('g.p3')),
          (select rank from kollex.get_monthly_leaderboard() where user_id = tests.id('g.p4')), 'ex aequo : même rang');
select tests.logout();

-- Carte échangée puis récupérée : aucun point en plus pour p1.
update kollex.card_instances set owner_id = tests.id('g.p2') where id = tests.id('m.c1');
insert into kollex.instance_history (org_id, instance_id, from_owner, to_owner, reason, created_at)
  values (tests.id('g.org'), tests.id('m.c1'), tests.id('g.p1'), tests.id('g.p2'), 'trade', kollex_private.now());
update kollex.card_instances set owner_id = tests.id('g.p1') where id = tests.id('m.c1');
insert into kollex.instance_history (org_id, instance_id, from_owner, to_owner, reason, created_at)
  values (tests.id('g.org'), tests.id('m.c1'), tests.id('g.p2'), tests.id('g.p1'), 'trade', kollex_private.now());
select is((select count(*)::int from kollex.first_acquisitions where user_id = tests.id('g.p1')), 1, 'p1 : toujours une seule première obtention');
select is((select count(*)::int from kollex.bonus_points where user_id = tests.id('g.p1') and reason = 'rarity_completed'), 1, 'p1 : bonus unique');
select is((select reason from kollex.first_acquisitions where user_id = tests.id('g.p2')), 'trade', 'p2 : première obtention par échange');

select tests.login_as('g.p2');
select is((select score from kollex.get_monthly_leaderboard() where user_id = tests.id('g.p1')), 11, 'p1 ce mois-ci : inchangé après l''aller-retour');
select is((select score from kollex.get_monthly_leaderboard() where user_id = tests.id('g.p2')), 11,
  'p2 ce mois-ci : la Commune (1) + son bonus (10), même cédée ensuite');
select is((select score from kollex.get_leaderboard() where user_id = tests.id('g.p2')), 10, 'p2 général : carte cédée (0) mais bonus acquis (10)');
select tests.logout();

-- Passage du mois à minuit, heure de Paris.
select set_config('app.fake_now', '2027-03-31 23:59:59+02', true);
select tests.login_as('g.p2');
select is((select score from kollex.get_monthly_leaderboard() where user_id = tests.id('g.p1')), 11, '31 mars, 23 h 59 (Paris) : encore mars');
select tests.logout();
select set_config('app.fake_now', '2027-04-01 00:00:00+02', true);
select tests.login_as('g.p2');
select is((select score from kollex.get_monthly_leaderboard() where user_id = tests.id('g.p1')), 0, '1er avril, 0 h (Paris) : « Ce mois-ci » repart de zéro');
select is((select score from kollex.get_leaderboard() where user_id = tests.id('g.p1')), 11, '1er avril : le classement général ne change pas');
select tests.logout();

-- En avril : une Légendaire (15) qui complète les Légendaires (+10).
select tests.give('g.p1', 'cat.legendary', 'm.l1');
select tests.login_as('g.p2');
select is((select score from kollex.get_monthly_leaderboard() where user_id = tests.id('g.p1')), 25, 'avril : Légendaire (15) + bonus (10)');
select is((select score from kollex.get_leaderboard() where user_id = tests.id('g.p1')), 36, 'général : 1 + 15 + deux bonus (20)');
select tests.logout();
update kollex_private.game_config set value = '0' where key = 'rarity_complete_bonus_points';

-- Cloisonnement.
select tests.login_as('x.p1');
select ok(not exists (select 1 from kollex.get_leaderboard() where org_id = tests.id('g.org')), 'autre CSE : ne voit pas le classement de g');
select is((select count(*)::int from kollex.first_acquisitions where org_id = tests.id('g.org')), 0, 'autre CSE : aucune première obtention de g');
select tests.logout();
select tests.login_as('g.p2');
select is((select count(*)::int from kollex.first_acquisitions where user_id = tests.id('g.p1')), 0,
  'un joueur ne lit pas les premières obtentions d''un autre');
select tests.logout();
select tests.login_as('a.m1');
select throws_ok('select * from kollex.get_leaderboard()', '42501', 'Module indisponible.', 'CSE sans Kollex : classement refusé');
select tests.logout();
select tests.login_as('super');
select throws_ok('select * from kollex.get_monthly_leaderboard()', '42501', 'Module indisponible.',
  'super-admin (pas membre) : pas de classement global');
select tests.logout();
select tests.login_anon();
select throws_ok('select * from kollex.get_monthly_leaderboard()', '42501', null, 'visiteur : refusé');
select tests.logout();

-- =============================================================================
-- 3. Fil « Ça tire chez les collègues » (40_cse_activity)
-- =============================================================================
delete from kollex.first_acquisitions where org_id in (tests.id('g.org'), tests.id('x.org'));
insert into kollex.first_acquisitions (org_id, user_id, card_id, first_at, reason)
select m.org_id, m.user_id, tests.id(v.card), kollex_private.now() - v.ago, v.reason
  from (values ('g.p1', 'cat.common',    interval '1 hour',  'pack'),
               ('g.p1', 'cat.epic',      interval '2 hours', 'pack'),
               ('g.p1', 'cat.legendary', interval '3 hours', 'admin'),
               ('g.p2', 'cat.epic',      interval '10 days', 'pack'),
               ('x.p1', 'cat.legendary', interval '1 hour',  'pack')) v(usr, card, ago, reason)
  join platform.memberships m on m.user_id = tests.id(v.usr);

select tests.login_as('g.p2');
select is(jsonb_array_length(kollex.get_cse_activity()), 1, 'une seule trouvaille visible');
select is(kollex.get_cse_activity() -> 0 ->> 'number', 'T003', 'l''Épique de p1 (paquet, il y a 2 h)');
select is(kollex.get_cse_activity() -> 0 ->> 'display_name', 'P1 g', 'nom du membre');
select is(kollex.get_cse_activity() -> 0 -> 'is_me', 'false'::jsonb, 'ce n''est pas moi');
select ok(not exists (select 1 from jsonb_array_elements(kollex.get_cse_activity()) x where x ->> 'user_id' = tests.id('x.p1')::text),
  'jamais un joueur d''un autre CSE');
select ok(kollex.get_cse_activity()::text !~* 'pity|without_epic|instance_id', 'rien sur le rattrapage ni les exemplaires');
select tests.logout();
select tests.login_anon();
select throws_ok('select kollex.get_cse_activity()', '42501', null, 'visiteur : refusé');
select tests.logout();

-- =============================================================================
-- 4. Présence
-- =============================================================================
select tests.login_as('g.p1');
select lives_ok('select kollex.record_login()', 'p1 se connecte');
select is((kollex.get_presence() ->> 'streak_days')::int, 1, 'p1 : sa série de connexions');
select throws_ok(format('select kollex.get_presence(%L)', tests.id('g.p2')), '42501', null, 'p1 : la présence d''un collègue est refusée');
select tests.logout();
select tests.login_as('g.admin');
select is((kollex.get_presence(tests.id('g.p1')) ->> 'streak_days')::int, 1, 'admin : présence d''un membre de son CSE');
select is((kollex.get_presence(tests.id('g.p2')) ->> 'streak_days')::int, 0, 'membre jamais venu : série à 0');
select throws_ok(format('select kollex.get_presence(%L)', tests.id('x.p1')), '42501', null, 'admin : membre d''un autre CSE refusé');
select tests.logout();

-- =============================================================================
-- 5. Notifications (26_notifications_settings, partie notifications)
-- =============================================================================
delete from kollex.notifications where org_id = tests.id('g.org');
insert into kollex.notifications (id, org_id, user_id, type) values
  (tests.new_id('n.p1a'), tests.id('g.org'), tests.id('g.p1'), 'un'),
  (tests.new_id('n.p1b'), tests.id('g.org'), tests.id('g.p1'), 'deux'),
  (tests.new_id('n.p2'),  tests.id('g.org'), tests.id('g.p2'), 'trois'),
  (tests.new_id('n.adm'), tests.id('g.org'), tests.id('g.admin'), 'admin');

select tests.login_as('g.p1');
select is((select count(*)::int from kollex.notifications), 2, 'p1 ne voit que ses notifications');
select is(kollex.mark_notifications_read(array[tests.id('n.p2')]), 0, 'marquer la notification d''un autre : rien');
select is(kollex.mark_notifications_read(array[tests.id('n.p1a')]), 1, 'marquer une seule notification');
select is((select count(*)::int from kollex.notifications where read_at is null), 1, 'l''autre reste non lue');
select is(kollex.mark_notifications_read(), 1, 'tout marquer comme lu');
select is(kollex.mark_notifications_read(), 0, 'deuxième fois : plus rien');
select throws_ok(format($$insert into kollex.notifications (org_id, user_id, type) values (%L, %L, 'faux')$$,
  tests.id('g.org'), tests.id('g.p2')), '42501', null, 'un joueur ne crée pas de notification');
select tests.logout();
select ok((select read_at is null from kollex.notifications where id = tests.id('n.p2')), 'la notification de p2 reste non lue');

select tests.login_as('g.admin');
select is(kollex.mark_notifications_read(), 1, 'admin : ses notifications');
select tests.logout();
select tests.login_anon();
select throws_ok('select kollex.mark_notifications_read()', '42501', null, 'visiteur : refusé');
select tests.logout();
select ok(exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                   and schemaname = 'kollex' and tablename = 'notifications'), 'notifications diffusées par Realtime');

-- =============================================================================
-- 6. Badges vus, badges secrets restants (24_badge_seen)
-- =============================================================================
insert into kollex.user_badges (org_id, user_id, badge_id, obtained_at) values
  (tests.id('g.org'), tests.id('g.p1'), tests.id('plat.public'), kollex_private.now()),
  (tests.id('g.org'), tests.id('g.p1'), tests.id('plat.secret_won'), kollex_private.now())
on conflict do nothing;

select tests.login_as('g.p1');
select is((select count(*)::int from kollex.user_badges where user_id = tests.id('g.p1') and seen_at is null), 2, 'deux badges non vus');
select lives_ok(format('select kollex.mark_badge_seen(%L)', tests.id('plat.public')), 'marquer son badge comme vu');
create temp table s1 on commit drop as
  select seen_at from kollex.user_badges where user_id = tests.id('g.p1') and badge_id = tests.id('plat.public');
grant select on s1 to authenticated;
select ok((select seen_at is not null from s1), 'badge marqué vu');
select set_config('app.fake_now', '2027-04-01 01:00:00+02', true);
select kollex.mark_badge_seen(tests.id('plat.public'));
select is((select seen_at from kollex.user_badges where user_id = tests.id('g.p1') and badge_id = tests.id('plat.public')),
  (select seen_at from s1), 'marquer deux fois : la date ne change pas');
select throws_ok(format('select kollex.mark_badge_seen(%L)', tests.id('plat.secret_hidden')), 'P0001', 'Ce badge ne vous appartient pas.',
  'badge non obtenu : refusé');
select is(kollex.secret_badges_remaining(), 1, 'badges secrets : 2 au total, 1 découvert, 1 à découvrir');
select ok(exists (select 1 from kollex.badges where id = tests.id('plat.secret_won')), 'badge secret obtenu : visible');
select ok(not exists (select 1 from kollex.badges where id = tests.id('plat.secret_hidden')), 'badge secret non obtenu : invisible');
select tests.logout();

select tests.login_as('g.p2');
select throws_ok(format('select kollex.mark_badge_seen(%L)', tests.id('plat.secret_won')), 'P0001', 'Ce badge ne vous appartient pas.',
  'badge d''un autre joueur : refusé');
select is(kollex.secret_badges_remaining(), 2, 'p2 : ses 2 badges secrets à découvrir');
select tests.logout();
select is((select seen_at from kollex.user_badges where user_id = tests.id('g.p1') and badge_id = tests.id('plat.secret_won')), null,
  'le badge de p1 n''a pas été touché');

-- =============================================================================
-- 7. « Signaler » (35_feedback) : admins du CSE
-- =============================================================================
select tests.login_as('g.admin');
select ok(kollex.submit_feedback('bug', '  Le bouton ne répond pas  ', '/kollex/admin', 'Mozilla/5.0') is not null, 'admin : signalement envoyé');
select ok(kollex.submit_feedback('idea', 'Un classement par service ?') is not null, 'admin : idée envoyée (sans page)');
select is((select count(*)::int from kollex.feedback), 2, 'admin : voit ses deux messages');
select is((select message from kollex.feedback where kind = 'bug'), 'Le bouton ne répond pas', 'message nettoyé (espaces)');
select is((select status from kollex.feedback where kind = 'bug'), 'new', 'statut « nouveau » au départ');
select is((select org_id from kollex.feedback where kind = 'bug'), tests.id('g.org'), 'CSE de l''auteur enregistré');
select throws_ok($$select kollex.submit_feedback('autre', 'texte')$$, 'P0001', null, 'type inconnu : refusé');
select throws_ok($$select kollex.submit_feedback('bug', ' a ')$$, 'P0001', null, 'message trop court : refusé');
select throws_ok(format($$select kollex.submit_feedback('bug', %L)$$, repeat('x', 4001)), 'P0001', null, 'message trop long : refusé');
select throws_ok(format($$insert into kollex.feedback (org_id, author_id, kind, message) values (%L, %L, 'bug', 'direct')$$,
  tests.id('g.org'), tests.id('g.admin')), '42501', null, 'écriture directe : refusée');
select is((select count(*)::int from (select kollex.submit_feedback('change', 'message ' || i) from generate_series(1, 18) i) x), 18,
  '18 de plus dans la journée : acceptés');
select throws_ok($$select kollex.submit_feedback('bug', 'un de trop')$$, 'P0001', null, '21e signalement du jour : refusé');
select tests.logout();

select tests.login_as('g.p1');
select throws_ok($$select kollex.submit_feedback('bug', 'je suis membre')$$, '42501', 'Action réservée aux admins du CSE.', 'membre : envoi refusé');
select is((select count(*)::int from kollex.feedback), 0, 'membre : ne voit aucun signalement');
select tests.logout();
select tests.login_as('x.admin');
select is((select count(*)::int from kollex.feedback), 0, 'admin d''un autre CSE : ne voit rien');
select tests.logout();
select tests.login_as('super');
select is((select count(*)::int from kollex.feedback where org_id = tests.id('g.org')), 20, 'super-admin : lit les signalements');
select tests.logout();
select tests.login_anon();
select throws_ok($$select kollex.submit_feedback('bug', 'visiteur')$$, '42501', null, 'visiteur : refusé');
select tests.logout();

delete from platform.organizations where id = tests.id('g.org');
select is((select count(*)::int from kollex.feedback where org_id = tests.id('g.org')), 0, 'CSE supprimé : ses signalements aussi');

select * from finish();
rollback;
