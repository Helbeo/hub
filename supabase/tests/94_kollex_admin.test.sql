-- =============================================================================
-- KOLLEX K2d — Administration du jeu (portage des tests Kollex 25_launch,
-- 26_notifications_settings (réglage des échanges), 28_admin_gifts, 29_gold_ticket,
-- 30_admin_badges, 60_admin).
-- Différences voulues : l'admin joue (il peut se donner carte, paquet, badge :
-- journalisé) ; plus de « compte joueur relié » ; rôles gérés par le socle.
-- CSE de jeu « g » et « x » (lancés), « n » (pas encore lancé). « a » : sans Kollex.
-- =============================================================================
begin;
set local app.fake_now = '2027-03-01 10:00:00+01';
\ir fixtures/platform.psql
\ir fixtures/kollex.psql
select tests.make_game_org('g');
select tests.make_game_org('x');
select tests.make_game_org('n', false);
select no_plan();


-- =============================================================================
-- 1. Droits : réservé aux admins du CSE, Kollex actif
-- =============================================================================
select tests.login_as('g.p1');
select throws_ok('select kollex.launch_game()', '42501', 'Action réservée aux admins du CSE.', 'membre : lancement refusé');
select throws_ok(format('select kollex.give_card(%L, %L)', tests.id('g.p1'), tests.id('cat.legendary')),
  '42501', 'Action réservée aux admins du CSE.', 'membre : ne se donne pas de carte');
select throws_ok(format('select kollex.grant_pack(%L)', tests.id('g.p1')), '42501', null, 'membre : ne se donne pas de paquet');
select throws_ok($$select kollex.update_settings('{"trades_enabled": false}')$$, '42501', null, 'membre : réglages refusés');
select throws_ok('select kollex.get_admin_gifts()', '42501', null, 'membre : écran des cadeaux refusé');
select throws_ok('select kollex.get_admin_gold_tickets()', '42501', null, 'membre : tickets d''or refusés');
select throws_ok($$select kollex.create_org_badge('Pirate', '🏴', null, 'manual')$$, '42501', null, 'membre : badge refusé');
select throws_ok('select kollex.get_admin_badges()', '42501', null, 'membre : écran des badges refusé');
select throws_ok($$select kollex.platform_set_rarities('[{"code": "common", "points": 2}]')$$, '42501',
  'Action réservée à l''Éditeur.', 'membre : barème refusé');
select tests.logout();
select tests.login_as('a.admin');
select throws_ok('select kollex.get_admin_gifts()', '42501', 'Module indisponible.', 'admin d''un CSE sans Kollex : refusé');
select tests.logout();
select tests.login_anon();
select throws_ok('select kollex.launch_game()', '42501', null, 'visiteur : refusé');
select tests.logout();

-- =============================================================================
-- 2. Lancement (25_launch)
-- =============================================================================
select tests.login_as('n.p1');
select throws_ok('select kollex.open_pack()', 'P0001', 'Le jeu n''est pas encore lancé dans votre CSE. Encore un peu de patience !',
  'avant le lancement : paquet refusé');
select tests.logout();

update kollex.cards set status = 'retired' where org_id is null and status = 'published';
select tests.login_as('n.admin');
select throws_ok('select kollex.launch_game()', 'P0001', 'Impossible de lancer le jeu : aucune carte n''est tirable dans votre CSE.',
  'pas de lancement sans carte tirable');
select tests.logout();
update kollex.cards set status = 'published' where org_id is null and status = 'retired' and number <> 'T006';

select tests.login_as('n.admin');
select lives_ok('select kollex.launch_game()', 'l''admin lance le jeu');
select throws_ok('select kollex.launch_game()', 'P0001', 'Le jeu est déjà lancé dans votre CSE (depuis le 01/03/2027 à 10:00).',
  'un second lancement est refusé');
select tests.logout();
select is((select launched_at from kollex.org_state where org_id = tests.id('n.org')), '2027-03-01 10:00:00+01'::timestamptz,
  'date de lancement enregistrée');
select ok(exists (select 1 from platform.audit_log where org_id = tests.id('n.org') and action = 'kollex_launch_game'),
  'lancement inscrit au journal');
select set_eq($$select user_id from kollex.notifications where org_id = tests.id('n.org') and type = 'game_launched'$$,
  array[tests.id('n.p1'), tests.id('n.p2'), tests.id('n.p3'), tests.id('n.p4')], 'les membres sont prévenus (pas l''admin qui lance)');
select throws_ok(format('update kollex.org_state set launched_at = null where org_id = %L', tests.id('n.org')),
  '23514', 'Le lancement du jeu est définitif : sa date ne peut plus être modifiée.', 'le lancement est définitif');
select tests.login_as('n.p1');
select lives_ok('select kollex.open_pack()', 'après le lancement : paquet possible');
select tests.logout();

-- CSE sans collection de base : lancement refusé.
insert into platform.organizations (id, name, subdomain) values (tests.new_id('v.org'), 'CSE v', 'game-v'), (tests.new_id('w.org'), 'CSE w', 'game-w');
insert into platform.org_modules (org_id, module) values (tests.id('v.org'), 'kollex');

-- K6 (migration 44) : activer Kollex crée la collection de base, une seule fois.
select is((select count(*)::int from kollex.sets where org_id = tests.id('v.org') and is_base), 1,
  'activation : collection de base créée');
select is((select name from kollex.sets where org_id = tests.id('v.org') and is_base), 'Collection de base',
  'activation : nom « Collection de base »');
insert into tests.ids (key, id) select 'v.base', id from kollex.sets where org_id = tests.id('v.org') and is_base;
update platform.org_modules set disabled_at = now() where org_id = tests.id('v.org') and module = 'kollex';
select is((select count(*)::int from kollex.sets where org_id = tests.id('v.org')), 1, 'suspension : collection gardée');
update platform.org_modules set disabled_at = null where org_id = tests.id('v.org') and module = 'kollex';
select is((select id from kollex.sets where org_id = tests.id('v.org') and is_base), tests.id('v.base'),
  'réactivation : même collection, rien de recréé');
update platform.org_modules set hidden_at = now() where org_id = tests.id('v.org') and module = 'kollex';
update platform.org_modules set hidden_at = null where org_id = tests.id('v.org') and module = 'kollex';
select is((select count(*)::int from kollex.sets where org_id = tests.id('v.org')), 1, 'masquer / afficher : rien de changé');
select is((select count(*)::int from kollex.sets where org_id = tests.id('w.org')), 0,
  'un autre CSE sans Kollex : aucune collection');
select ok(not has_function_privilege('authenticated', 'kollex_private.creer_collection_de_base()', 'execute'),
  'fonction du déclencheur : non appelable par l''API');

-- Sans collection de base (retirée pour le test) : lancement refusé.
delete from kollex.sets where org_id = tests.id('v.org');
insert into auth.users (id, email) values (tests.new_id('v.admin'), 'v-admin@test.local');
insert into platform.memberships (user_id, org_id, role, display_name) values (tests.id('v.admin'), tests.id('v.org'), 'admin', 'Admin v');
select tests.login_as('v.admin');
select throws_ok('select kollex.launch_game()', 'P0001', 'Impossible de lancer le jeu : votre CSE n''a pas encore de collection de base.',
  'sans collection de base : refusé (état du jeu créé au besoin)');
select tests.logout();

-- =============================================================================
-- 3. Réglage des échanges (26_notifications_settings)
-- =============================================================================
select tests.give('g.p1', 'cat.common', 'gc1');
select tests.give('g.p2', 'cat.common', 'gc2');
select tests.give('g.p3', 'cat.rare',   'gr3');
select tests.give('g.p4', 'cat.rare',   'gr4');
select tests.give('x.p1', 'cat.common', 'xc1');
select tests.give('x.p2', 'cat.common', 'xc2');
select tests.login_as('g.p1');
select lives_ok(format('select kollex.create_trade(%L, %L)', tests.id('gc1'), tests.id('gc2')), 'offre p1 → p2');
select tests.login_as('g.p3');
select lives_ok(format('select kollex.create_trade(%L, %L)', tests.id('gr3'), tests.id('gr4')), 'offre p3 → p4');
select tests.login_as('x.p1');
select lives_ok(format('select kollex.create_trade(%L, %L)', tests.id('xc1'), tests.id('xc2')), 'offre dans un autre CSE');
select tests.logout();

delete from kollex.notifications where org_id = tests.id('g.org');
select tests.login_as('g.admin');
select is(kollex.update_settings('{"trades_enabled": false}'), '{"trades_enabled": false}'::jsonb, 'échanges fermés');
select throws_ok($$select kollex.update_settings('{"trades_enabled": "non"}')$$, 'P0001', null, 'valeur non booléenne : refusée');
select throws_ok($$select kollex.update_settings('{"plan": "pro"}')$$, 'P0001', 'Réglage inconnu ou non modifiable : « plan ».',
  'réglage inconnu : refusé');
select tests.logout();
select is((select count(*)::int from kollex.trades where org_id = tests.id('g.org') and status = 'cancelled'), 2, 'les 2 offres sont annulées');
select is((select count(*)::int from kollex.card_instances where locked and org_id = tests.id('g.org')), 0, 'cartes déverrouillées');
select set_eq(
  $$select user_id from kollex.notifications where org_id = tests.id('g.org') and type = 'trade_cancelled' and payload ->> 'reason' = 'trades_disabled'$$,
  array[tests.id('g.p1'), tests.id('g.p2'), tests.id('g.p3'), tests.id('g.p4')], 'les 4 joueurs concernés sont prévenus');
select is((select details from platform.audit_log where org_id = tests.id('g.org') and action = 'kollex_update_settings'
            order by created_at desc limit 1), '{"trades_enabled": false, "cancelled_trades": 2}'::jsonb, 'journal : réglage et offres annulées');
select is((select status from kollex.trades where org_id = tests.id('x.org')), 'pending', 'l''offre de l''autre CSE n''est pas touchée');
select tests.login_as('g.p2');
select throws_ok(format('select kollex.create_trade(%L, %L)', tests.id('gc2'), tests.id('gc1')), 'P0001',
  'Les échanges sont désactivés dans votre CSE.', 'échanges fermés : offre refusée');
select tests.logout();
select tests.login_as('g.admin');
select is(kollex.update_settings('{"trades_enabled": true}'), '{"trades_enabled": true}'::jsonb, 'échanges rouverts');
select tests.logout();
select tests.login_as('g.p2');
select lives_ok(format('select kollex.create_trade(%L, %L)', tests.id('gc2'), tests.id('gc1')), 'échanges rouverts : offre possible');
select tests.logout();

-- =============================================================================
-- 4. Exclusions (60_admin)
-- =============================================================================
insert into kollex.cards (id, org_id, number, name, category, abilities, rarity_id, status)
  values (tests.new_id('cse_card'), tests.id('g.org'), 'CSE-01', 'Notre carte', 'Lieu', '[{},{}]', 2, 'validated');
select tests.login_as('g.admin');
select throws_ok(format('select kollex.set_card_exclusion(%L, true)', tests.id('cat.common')), 'P0001',
  'Impossible d''exclure cette carte : il doit rester au moins 30 cartes « Commune » tirables (il en resterait 0).',
  'exclusion sous le minimum d''une rareté : refusée');
select tests.logout();
update kollex.rarities set min_after_exclusion = 0 where code = 'rare';
select tests.login_as('g.admin');
select lives_ok(format('select kollex.set_card_exclusion(%L, true)', tests.id('cat.rare')), 'exclusion au-dessus du minimum : acceptée');
select tests.logout();
select ok(not exists (select 1 from kollex_private.drawable_cards_for(tests.id('g.org')) where id = tests.id('cat.rare')), 'carte exclue : plus tirable');
select ok(exists (select 1 from kollex_private.drawable_cards_for(tests.id('x.org')) where id = tests.id('cat.rare')), 'autre CSE : non touché');
select tests.login_as('g.admin');
select lives_ok(format('select kollex.set_card_exclusion(%L, false)', tests.id('cat.rare')), 'réintégration');
select throws_ok(format('select kollex.set_card_exclusion(%L, true)', tests.id('cse_card')), 'P0001',
  'Seules les cartes publiées du catalogue peuvent être exclues.', 'une carte du CSE ne s''exclut pas');
select tests.logout();
select is((select count(*)::int from platform.audit_log where org_id = tests.id('g.org') and action = 'kollex_set_card_exclusion'), 2,
  'exclusion et réintégration journalisées');

-- =============================================================================
-- 5. Cadeaux (28_admin_gifts, 60_admin)
-- =============================================================================
select tests.login_as('g.admin');
select set_eq($$select j ->> 'display_name' from jsonb_array_elements(kollex.get_admin_gifts() -> 'players') j$$,
  array['Admin g', 'P1 g', 'P2 g', 'P3 g', 'P4 g'], 'destinataires proposés : tous les membres du CSE (l''admin joue)');
select ok(not exists (select 1 from jsonb_array_elements(kollex.get_admin_gifts() -> 'cards') j where j ->> 'id' = tests.id('cat.draft')::text),
  'une carte non publiée n''est pas proposée');
select is(kollex.get_admin_gifts() -> 'pack_batches', '[]'::jsonb, 'aucun paquet offert');
select is((kollex.grant_pack(null, '2027-03-03 23:59:59+01') ->> 'granted')::int, 5, 'paquet offert aux 5 membres');
select throws_ok(format('select kollex.grant_pack(%L)', tests.id('x.p1')), '42501', 'Ce compte n''est pas membre de votre CSE.',
  'paquet pour un membre d''un autre CSE : refusé');
select throws_ok($$select kollex.grant_pack(null, '2027-02-01')$$, 'P0001', 'La date d''expiration doit être dans le futur.',
  'date d''expiration passée : refusée');
select tests.logout();
select is((select count(*)::int from kollex.notifications where type = 'pack_granted' and org_id = tests.id('g.org')), 5, 'les 5 membres sont prévenus');

select tests.login_as('g.p1');
select is(jsonb_array_length(kollex.get_today() -> 'bonus_packs'), 1, 'p1 voit son paquet bonus');
select lives_ok(format('select kollex.open_pack(%L)', (kollex.get_today() -> 'bonus_packs' -> 0 ->> 'grant_id')), 'p1 ouvre son paquet bonus');
select tests.logout();

select set_config('app.fake_now', '2027-03-02 10:00:00+01', true);
select tests.login_as('g.admin');
select is((kollex.grant_pack(tests.id('g.p2'), null) ->> 'granted')::int, 1, 'paquet offert à p2');
select is(jsonb_array_length(kollex.get_admin_gifts() -> 'pack_batches'), 2, 'deux envois listés');
select is(kollex.get_admin_gifts() -> 'pack_batches' -> 0 ->> 'user_name', 'P2 g', 'envoi le plus récent : à p2');
select is((kollex.get_admin_gifts() -> 'pack_batches' -> 0 ->> 'to_all')::boolean, false, 'envoi à un membre');
select is((kollex.get_admin_gifts() -> 'pack_batches' -> 1 ->> 'to_all')::boolean, true, 'envoi à tout le CSE');
select is((kollex.get_admin_gifts() -> 'pack_batches' -> 1 ->> 'opened')::int, 1, 'tout le CSE : 1 ouvert');
select is((kollex.get_admin_gifts() -> 'pack_batches' -> 1 ->> 'pending')::int, 4, 'tout le CSE : 4 en attente');
select is(kollex.get_admin_gifts() -> 'pack_batches' -> 1 ->> 'admin_name', 'Admin g', 'envoi : nom de l''admin');
select tests.logout();

select set_config('app.fake_now', '2027-03-04 10:00:00+01', true);
select tests.login_as('g.admin');
select is((kollex.get_admin_gifts() -> 'pack_batches' -> 1 ->> 'expired')::int, 4, 'tout le CSE : 4 expirés');
select is((kollex.get_admin_gifts() -> 'pack_batches' -> 0 ->> 'pending')::int, 1, 'paquet sans date : toujours en attente');
select tests.logout();
create temp table g3 on commit drop as
  select id from kollex.pack_grants where user_id = tests.id('g.p3') and used_at is null;
grant select on g3 to authenticated;
select tests.login_as('g.p3');
select is(jsonb_array_length(kollex.get_today() -> 'bonus_packs'), 0, 'p3 : paquet expiré, plus affiché');
select throws_ok(format('select kollex.open_pack(%L)', (select id from g3)), 'P0001', null, 'p3 : paquet expiré, ouverture refusée');
select tests.logout();

-- Don de carte.
select tests.login_as('g.admin');
select lives_ok(format('select kollex.give_card(%L, %L)', tests.id('g.p4'), tests.id('cat.epic')), 'carte offerte à p4');
select lives_ok(format('select kollex.give_card(%L, %L)', tests.id('g.p4'), tests.id('cse_card')), 'carte du CSE offerte à p4');
select set_config('app.fake_now', '2027-03-04 10:05:00+01', true);
select lives_ok(format('select kollex.give_card(%L, %L)', tests.id('g.admin'), tests.id('cat.common')),
  'l''admin joue : il peut se donner une carte (journalisé)');
select is(kollex.get_admin_gifts() -> 'card_gifts' -> 0 ->> 'user_name', 'Admin g', 'historique : la plus récente en tête');
select ok(exists (select 1 from jsonb_array_elements(kollex.get_admin_gifts() -> 'card_gifts') j
                   where j ->> 'user_name' = 'P4 g' and j -> 'card' ->> 'id' = tests.id('cat.epic')::text and j ->> 'admin_name' = 'Admin g'),
  'historique : destinataire, carte, admin');
select throws_ok(format('select kollex.give_card(%L, %L)', tests.id('g.p1'), tests.id('cat.draft')), 'P0001',
  'Cette carte n''est pas disponible dans votre CSE.', 'pas de carte non tirable');
select throws_ok(format('select kollex.give_card(%L, %L)', tests.id('x.p1'), tests.id('cat.epic')), '42501',
  'Ce compte n''est pas membre de votre CSE.', 'membre d''un autre CSE : refusé');
select tests.logout();
select is((select count(*)::int from kollex.card_instances where owner_id = tests.id('g.p4') and card_id = tests.id('cat.epic') and origin = 'admin'),
  1, 'p4 possède la carte (origine admin)');
select is((select count(*)::int from kollex.instance_history where to_owner = tests.id('g.p4') and reason = 'admin'), 3,
  'historique écrit (2 dons + le don du jeu d''essai)');
select is((select count(*)::int from kollex.notifications where user_id = tests.id('g.p4') and type = 'card_given'
            and payload ->> 'card_id' = tests.id('cat.epic')::text), 1, 'p4 prévenu');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('g.org') and action in ('kollex_grant_pack', 'kollex_give_card')), 5,
  'journal : 2 envois de paquets, 3 cartes');

select tests.login_as('x.admin');
select is(kollex.get_admin_gifts() -> 'pack_batches', '[]'::jsonb, 'autre CSE : aucun paquet de g');
select is(kollex.get_admin_gifts() -> 'card_gifts', '[]'::jsonb, 'autre CSE : aucune carte de g');
select ok(not exists (select 1 from jsonb_array_elements(kollex.get_admin_gifts() -> 'players') j where j ->> 'display_name' like '% g'),
  'autre CSE : aucun membre de g');
select tests.logout();

-- =============================================================================
-- 6. Tickets d'or (29_gold_ticket, 60_admin)
-- =============================================================================
select set_config('app.fake_now', '2027-03-05 10:00:00+01', true);
select tests.login_as('g.admin');
select throws_ok(format($$select kollex.create_gold_ticket('Lot', null, %L, 1, null, '2027-03-10 23:00:00+01')$$, tests.id('x.org') || '/x.png'),
  'P0001', 'Image invalide.', 'image d''un autre CSE : refusée');
select throws_ok(format($$select kollex.create_gold_ticket('Lot', null, %L, 1, null, '2027-03-10 23:00:00+01')$$, tests.id('g.org') || '/../x.png'),
  'P0001', 'Image invalide.', 'chemin avec « .. » : refusé');
select throws_ok($$select kollex.create_gold_ticket('Lot', null, 'x.png', 1, null, '2027-03-10 23:00:00+01')$$,
  'P0001', 'Image invalide.', 'image hors dossier : refusée');
select throws_ok(format($$select kollex.create_gold_ticket(%L, null, null, 3, null, '2027-03-10 23:00:00+01')$$, repeat('x', 81)),
  'P0001', 'Le nom du lot ne doit pas dépasser 80 caractères.', 'nom trop long : refusé');
select throws_ok($$select kollex.create_gold_ticket('Lot', null, null, 0, null, '2027-04-01')$$, 'P0001', 'Le stock doit être d''au moins 1.',
  'stock nul : refusé');
select throws_ok($$select kollex.create_gold_ticket('Lot', null, null, 1, null, '2027-02-01')$$, 'P0001', null, 'date de fin passée : refusée');
create temp table lot on commit drop as
  select (kollex.create_gold_ticket('Lot g', 'Un beau lot', tests.id('g.org') || '/lot.png', 3, null, '2027-03-10 23:00:00+01')
           ->> 'ticket_id')::uuid as id;
select lives_ok($$select kollex.create_gold_ticket('Lot futur', null, null, 2, '2027-03-07 00:00:00+01', '2027-03-12 23:00:00+01')$$,
  'lot à venir');
select tests.logout();
grant select on lot to authenticated;
select ok(exists (select 1 from platform.audit_log where org_id = tests.id('g.org') and action = 'kollex_create_gold_ticket'), 'création journalisée');

-- Stockage : dépôt par l'admin dans le dossier de son CSE ; lecture admin et gagnant.
select tests.login_as('g.admin');
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('kollex-tickets-or', %L)$$, tests.id('g.org') || '/lot.png'),
  'admin : dépose une image dans le dossier de son CSE');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('kollex-tickets-or', %L)$$, tests.id('x.org') || '/pirate.png'),
  '42501', null, 'admin : pas dans le dossier d''un autre CSE');
select tests.logout();
select tests.login_as('g.p2');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('kollex-tickets-or', %L)$$, tests.id('g.org') || '/membre.png'),
  '42501', null, 'membre : ne dépose pas');
select tests.logout();
insert into storage.objects (bucket_id, name) values ('kollex-tickets-or', tests.id('x.org') || '/lot-x.png');

-- p1 gagne le lot (écrit comme le fait open_pack).
insert into kollex.gold_ticket_wins (id, org_id, ticket_id, user_id)
  values (tests.new_id('win.p1'), tests.id('g.org'), (select id from lot), tests.id('g.p1'));

select tests.login_as('g.admin');
select is((select count(*)::int from storage.objects where bucket_id = 'kollex-tickets-or'), 1, 'admin : voit l''image de son CSE seulement');
select tests.logout();
select tests.login_as('g.p1');
select is((select count(*)::int from storage.objects where bucket_id = 'kollex-tickets-or'), 1, 'gagnant : voit l''image de son lot');
select tests.logout();
select tests.login_as('g.p2');
select is((select count(*)::int from storage.objects where bucket_id = 'kollex-tickets-or'), 0, 'autre membre : ne voit pas l''image');
select tests.logout();
select tests.login_as('x.admin');
select is((select count(*)::int from storage.objects where bucket_id = 'kollex-tickets-or' and name like tests.id('g.org') || '/%'), 0,
  'admin d''un autre CSE : ne voit pas l''image');
select tests.logout();

-- Écran admin.
select tests.login_as('g.admin');
select is(jsonb_array_length(kollex.get_admin_gold_tickets()), 2, 'admin : 2 lots');
create temp table lot_g on commit drop as select kollex.get_admin_gold_ticket((select id from lot)) as j;
select is((select (j ->> 'won')::int from lot_g), 1, 'lot : 1 gagné');
select is((select (j ->> 'remaining')::int from lot_g), 2, 'lot : 2 restants');
select is((select j ->> 'status' from lot_g), 'active', 'lot : en cours');
select is((select j -> 'winners' -> 0 ->> 'user_name' from lot_g), 'P1 g', 'gagnant : nom');
select is((select j ->> 'status' from jsonb_array_elements(kollex.get_admin_gold_tickets()) j where j ->> 'name' = 'Lot futur'), 'upcoming',
  'lot à venir : statut');
select tests.logout();
select tests.login_as('x.admin');
select throws_ok(format('select kollex.get_admin_gold_ticket(%L)', (select id from lot)), 'P0001',
  'Ticket d''or introuvable dans votre CSE.', 'lot d''un autre CSE : introuvable');
select throws_ok(format('select kollex.extend_gold_ticket(%L, %L)', (select id from lot), '2030-01-01'), 'P0001',
  'Ticket d''or introuvable dans votre CSE.', 'prolonger le lot d''un autre CSE : refusé');
select throws_ok(format('select kollex.mark_gold_delivered(%L)', tests.id('win.p1')), 'P0001',
  'Gain introuvable dans votre CSE.', 'remettre le lot d''un autre CSE : refusé');
select tests.logout();

-- Réclamation par le gagnant : les admins sont prévenus.
select tests.login_as('g.p2');
select throws_ok(format('select kollex.claim_gold_ticket(%L)', tests.id('win.p1')), 'P0001', 'Ce gain ne vous appartient pas.',
  'gain d''un autre : refusé');
select tests.logout();
select tests.login_as('g.p1');
select is(kollex.claim_gold_ticket(tests.id('win.p1')) ->> 'status', 'claimed', 'p1 réclame son lot');
select throws_ok(format('select kollex.claim_gold_ticket(%L)', tests.id('win.p1')), 'P0001', 'Ce gain a déjà été réclamé.',
  'deux fois : refusé');
select throws_ok('select kollex.get_admin_gold_tickets()', '42501', null, 'membre : liste des lots refusée');
select is((select count(*)::int from kollex.gold_tickets), 1, 'membre : ne voit que le lot qu''il a gagné');
select tests.logout();
select is((select count(*)::int from kollex.notifications where user_id = tests.id('g.admin') and type = 'gold_ticket_claimed'), 1,
  'l''admin est prévenu de la réclamation');

-- Remise.
select tests.login_as('g.admin');
select lives_ok(format('select kollex.mark_gold_delivered(%L)', tests.id('win.p1')), 'lot remis');
select throws_ok(format('select kollex.mark_gold_delivered(%L)', tests.id('win.p1')), 'P0001', 'Ce lot a déjà été remis.', 'deux fois : refusé');
select lives_ok(format('select kollex.extend_gold_ticket(%L, %L)', (select id from lot), '2027-03-20 23:00:00+01'), 'prolongation');
select throws_ok(format('select kollex.extend_gold_ticket(%L, %L)', (select id from lot), '2027-03-15 23:00:00+01'), 'P0001', null,
  'prolongation vers une date antérieure : refusée');
select tests.logout();
select is((select count(*)::int from kollex.notifications where user_id = tests.id('g.p1') and type = 'gold_ticket_delivered'
            and payload ->> 'name' = 'Lot g'), 1, 'gagnant prévenu : lot remis');
select is((select count(*)::int from platform.audit_log where action in ('kollex_mark_gold_delivered', 'kollex_extend_gold_ticket')
            and org_id = tests.id('g.org')), 2, 'remise et prolongation journalisées');

-- Fin automatique (tâche kollex_close_gold_tickets) : les admins sont prévenus du stock restant.
select set_config('app.fake_now', '2027-03-21 10:00:00+01', true);
select is(kollex_private.close_ended_gold_tickets(), 2, 'les 2 lots échus sont clos');
select is((select count(*)::int from kollex.gold_tickets where org_id = tests.id('g.org') and status = 'ended'), 2, 'statut « terminé »');
select is((select count(*)::int from kollex.notifications where user_id = tests.id('g.admin') and type = 'gold_ticket_ended'), 2,
  'admin prévenu : stock restant sur 2 lots');
select is(kollex_private.close_ended_gold_tickets(), 0, 'deuxième passage : rien');
select ok(exists (select 1 from cron.job where jobname = 'kollex_close_gold_tickets'), 'tâche kollex_close_gold_tickets planifiée');
select tests.login_as('g.admin');
select throws_ok('select kollex_private.close_ended_gold_tickets()', '42501', null, 'fin des lots : jamais appelable depuis le navigateur');
select tests.logout();

-- =============================================================================
-- 7. Badges du CSE (30_admin_badges, 60_admin)
-- =============================================================================
delete from kollex.card_instances where org_id = tests.id('g.org');
delete from kollex.user_badges where org_id = tests.id('g.org');
select tests.give('g.p1', 'cat.common', 'b.c1');
select tests.give('g.p1', 'cat.rare',   'b.r1');
select tests.give('g.p1', 'cat.epic',   'b.e1');
select tests.give('g.p2', 'cat.common', 'b.c2');

select tests.login_as('g.admin');
select throws_ok(format($$insert into kollex.badges (org_id, name, kind) values (%L, 'Direct', 'manual')$$, tests.id('g.org')),
  '42501', null, 'admin : pas d''écriture directe sur les badges');
select throws_ok($$select kollex.create_org_badge('X', '⭐', null, 'manual')$$, 'P0001', 'Le nom du badge doit faire entre 2 et 40 caractères.', 'nom trop court');
select throws_ok($$select kollex.create_org_badge('Sans icône', '', null, 'manual')$$, 'P0001', 'Choisissez une icône.', 'icône manquante');
select throws_ok($$select kollex.create_org_badge('Auto vide', '⭐', null, 'auto')$$, 'P0001', 'Choisissez une condition pour ce badge automatique.', 'auto sans condition');
select throws_ok($$select kollex.create_org_badge('Inconnu', '⭐', null, 'auto', '{"type": "hack", "value": 1}')$$, 'P0001', 'Condition inconnue.', 'condition inconnue');
select throws_ok($$select kollex.create_org_badge('Zéro', '⭐', null, 'auto', '{"type": "distinct_cards", "value": 0}')$$, 'P0001', null, 'nombre nul refusé');
select throws_ok($$select kollex.create_org_badge('Texte', '⭐', null, 'auto', '{"type": "distinct_cards", "value": "abc"}')$$, 'P0001', null, 'nombre invalide refusé');
select throws_ok($$select kollex.create_org_badge('Pourcent', '⭐', null, 'auto', '{"type": "collection_percent", "value": 150}')$$, 'P0001', 'Indiquez un pourcentage entre 1 et 100.', 'pourcentage > 100');
select throws_ok($$select kollex.create_org_badge('Rareté', '⭐', null, 'auto', '{"type": "rarity_count", "value": {"rarity": "mythique", "count": 1}}')$$, 'P0001', 'Choisissez une rareté.', 'rareté inconnue');
select throws_ok($$select kollex.create_org_badge('Catégorie', '⭐', null, 'auto', '{"type": "category_count", "value": {"category": "Inexistante", "count": 1}}')$$, 'P0001', null, 'catégorie inconnue');
select throws_ok(format($$select kollex.create_org_badge('Carte', '⭐', null, 'auto', %L)$$, jsonb_build_object('type', 'owns_card', 'value', tests.id('cat.draft'))),
  'P0001', 'Choisissez une carte tirable dans votre CSE.', 'carte non tirable');

create temp table auto3 on commit drop as
  select kollex.create_org_badge('Trois cartes', '🃏', 'Posséder 3 cartes différentes.', 'auto', '{"type": "distinct_cards", "value": "3"}') as j;
select is((select (j ->> 'awarded')::int from auto3), 1, 'badge automatique : attribué tout de suite à 1 membre');
select tests.logout();
select ok(exists (select 1 from kollex.user_badges where user_id = tests.id('g.p1') and badge_id = (select (j ->> 'badge_id')::uuid from auto3)),
  'p1 (3 cartes) a le badge');
select ok(not exists (select 1 from kollex.user_badges where user_id = tests.id('g.p2') and badge_id = (select (j ->> 'badge_id')::uuid from auto3)),
  'p2 (1 carte) ne l''a pas');
select is((select condition from kollex.badges where id = (select (j ->> 'badge_id')::uuid from auto3)),
  '{"type": "distinct_cards", "value": 3}'::jsonb, 'condition enregistrée proprement (nombre)');
select ok(exists (select 1 from kollex.notifications where user_id = tests.id('g.p1') and type = 'badge_awarded' and payload ->> 'name' = 'Trois cartes'),
  'p1 prévenu');
select ok(exists (select 1 from platform.audit_log where action = 'kollex_create_org_badge' and details ->> 'name' = 'Trois cartes'
                   and (details ->> 'awarded')::int = 1), 'création journalisée');

-- Plus tard, p2 atteint la condition.
select tests.give('g.p2', 'cat.rare', 'b.r2');
select tests.give('g.p2', 'cat.epic', 'b.e2');
select kollex_private.evaluate_badges(tests.id('g.org'), tests.id('g.p2'));
select ok(exists (select 1 from kollex.user_badges where user_id = tests.id('g.p2') and badge_id = (select (j ->> 'badge_id')::uuid from auto3)),
  'p2 obtient le badge quand il remplit la condition');

select tests.login_as('g.admin');
select is((kollex.create_org_badge('Épique', '💜', null, 'auto', '{"type": "rarity_count", "value": {"rarity": "epic", "count": 1}}') ->> 'awarded')::int, 2,
  'condition « cartes d''une rareté »');
select is((kollex.create_org_badge('Carte précise', '🎯', null, 'auto', jsonb_build_object('type', 'owns_card', 'value', tests.id('cat.rare'))) ->> 'awarded')::int, 2,
  'condition « carte précise »');
select lives_ok($$select kollex.create_org_badge('Échangeur', '🔁', null, 'auto', '{"type": "trades_count", "value": 1}')$$, 'condition « échanges »');
select lives_ok($$select kollex.create_org_badge('Assidu', '🔥', null, 'auto', '{"type": "login_streak", "value": 5}')$$, 'condition « série de connexions »');
select lives_ok($$select kollex.create_org_badge('Moitié', '🌓', null, 'auto', '{"type": "collection_percent", "value": 50}')$$, 'condition « % de la collection »');
select throws_ok($$select kollex.create_org_badge('trois CARTES', '🃏', null, 'manual')$$, 'P0001', 'Un badge porte déjà ce nom dans votre CSE.', 'nom déjà pris');

-- Badge manuel secret.
create temp table secret on commit drop as select kollex.create_org_badge('Mystère', '🕵️', 'Badge secret du CSE.', 'manual', null, true) as j;
select is((select (j ->> 'awarded')::int from secret), 0, 'badge manuel : personne au départ');
select tests.logout();
grant select on secret to authenticated;

select tests.login_as('g.p3');
select ok(not exists (select 1 from kollex.badges where name = 'Mystère'), 'membre : badge secret non obtenu, invisible');
select tests.logout();

select tests.login_as('g.admin');
select lives_ok(format('select kollex.award_badge(%L, %L)', tests.id('g.p3'), (select (j ->> 'badge_id')::uuid from secret)), 'admin attribue le badge à p3');
select throws_ok(format('select kollex.award_badge(%L, %L)', tests.id('g.p3'), (select (j ->> 'badge_id')::uuid from secret)),
  'P0001', 'Ce joueur a déjà ce badge.', 'deux fois : refusé');
select lives_ok(format('select kollex.award_badge(%L, %L)', tests.id('g.admin'), (select (j ->> 'badge_id')::uuid from secret)),
  'l''admin joue : il peut s''attribuer un badge manuel (journalisé)');
select throws_ok(format('select kollex.award_badge(%L, %L)', tests.id('x.p1'), (select (j ->> 'badge_id')::uuid from secret)),
  '42501', 'Ce compte n''est pas membre de votre CSE.', 'membre d''un autre CSE : refusé');
select throws_ok(format('select kollex.award_badge(%L, %L)', tests.id('g.p1'), tests.id('plat.public')),
  'P0001', 'Ce badge ne peut pas être attribué à la main.', 'un badge automatique ne s''attribue pas à la main');
select set_eq(format('select jsonb_array_elements_text(kollex.get_badge_holders(%L))::uuid', (select (j ->> 'badge_id')::uuid from secret)),
  array[tests.id('g.p3'), tests.id('g.admin')], 'qui a le badge');
select is((select (b ->> 'holders')::int from jsonb_array_elements(kollex.get_admin_badges() -> 'badges') b where b ->> 'name' = 'Mystère'), 2,
  'liste admin : 2 membres l''ont');
select is(jsonb_array_length(kollex.get_admin_badges() -> 'players'), 5, 'liste admin : les 5 membres');
select tests.logout();

select tests.login_as('g.p3');
select ok(exists (select 1 from kollex.badges where name = 'Mystère'), 'p3 voit le badge secret obtenu');
select tests.logout();

-- Désactivation : plus attribué, reste chez ceux qui l'ont.
select tests.login_as('g.admin');
select lives_ok(format('select kollex.set_badge_active(%L, false)', (select (j ->> 'badge_id')::uuid from auto3)), 'désactiver « Trois cartes »');
select tests.logout();
select tests.give('g.p4', 'cat.common', 'b.c4');
select tests.give('g.p4', 'cat.rare',   'b.r4');
select tests.give('g.p4', 'cat.epic',   'b.e4');
select kollex_private.evaluate_badges(tests.id('g.org'), tests.id('g.p4'));
select ok(not exists (select 1 from kollex.user_badges where user_id = tests.id('g.p4') and badge_id = (select (j ->> 'badge_id')::uuid from auto3)),
  'badge désactivé : plus attribué');
select ok(exists (select 1 from kollex.user_badges where user_id = tests.id('g.p1') and badge_id = (select (j ->> 'badge_id')::uuid from auto3)),
  'badge désactivé : reste chez p1');
select tests.login_as('g.admin');
select lives_ok(format('select kollex.set_badge_active(%L, false)', (select (j ->> 'badge_id')::uuid from secret)), 'désactiver « Mystère »');
select throws_ok(format('select kollex.award_badge(%L, %L)', tests.id('g.p4'), (select (j ->> 'badge_id')::uuid from secret)),
  'P0001', 'Ce badge ne peut pas être attribué à la main.', 'badge désactivé : attribution refusée');
select tests.logout();

-- Cloisonnement.
select tests.login_as('x.admin');
select ok(not exists (select 1 from jsonb_array_elements(kollex.get_admin_badges() -> 'badges') b where b ->> 'name' = 'Mystère'),
  'autre CSE : badges de g invisibles');
select throws_ok(format('select kollex.set_badge_active(%L, false)', (select (j ->> 'badge_id')::uuid from secret)),
  'P0001', 'Badge introuvable dans votre CSE.', 'autre CSE : désactivation refusée');
select throws_ok(format('select kollex.get_badge_holders(%L)', (select (j ->> 'badge_id')::uuid from secret)),
  'P0001', 'Badge introuvable dans votre CSE.', 'autre CSE : détenteurs refusés');
select lives_ok($$select kollex.create_org_badge('Mystère', '🕵️', null, 'manual')$$, 'même nom dans un autre CSE : accepté');
select tests.logout();

-- =============================================================================
-- 8. Barème des raretés (super-admin)
-- =============================================================================
select tests.login_as('g.admin');
select throws_ok($$select kollex.platform_set_rarities('[{"code": "common", "points": 2}]')$$, '42501', null, 'admin du CSE : refusé');
select tests.logout();
select tests.login_as('super');
select is((select (r ->> 'points')::int from jsonb_array_elements(kollex.platform_set_rarities('[{"code": "common", "points": 2}]')) r
            where r ->> 'code' = 'common'), 2, 'super-admin : points modifiés');
select throws_ok($$select kollex.platform_set_rarities('[{"code": "common", "slot4_rate": 99}]')$$, '23514', null,
  'taux dont le total n''est plus 100 % : refusé tout de suite');
select throws_ok($$select kollex.platform_set_rarities('[{"code": "common", "name": "X"}]')$$, 'P0001', null, 'champ non modifiable : refusé');
select throws_ok($$select kollex.platform_set_rarities('[{"code": "mythique", "points": 1}]')$$, 'P0001', 'Rareté inconnue : « mythique ».', 'rareté inconnue');
select throws_ok($$select kollex.platform_set_rarities('[]')$$, 'P0001', 'Aucune modification demandée.', 'rien à modifier');
select tests.logout();
select ok(exists (select 1 from platform.audit_log where org_id is null and action = 'kollex_set_rarities' and actor_id = tests.id('super')),
  'barème : journalisé (avant / après)');

select ok((select count(*) from platform.audit_log where actor_id = tests.id('g.admin') and action like 'kollex\_%') >= 15,
  'chaque action de l''admin est inscrite au journal du HUB');

select * from finish();
rollback;
