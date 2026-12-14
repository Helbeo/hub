-- =============================================================================
-- KOLLEX K2b — Lectures des échanges, notifications (portage du test Kollex 27_trades_read)
-- =============================================================================
begin;
set local app.fake_now = '2027-03-02 10:00:00+01';  -- mardi
\ir fixtures/platform.psql
\ir fixtures/kollex.psql
select tests.make_game_org('g');
select tests.make_game_org('x');  -- autre CSE où Kollex est actif
select no_plan();

select tests.give('g.p1', 'cat.common',    'c1');
select tests.give('g.p1', 'cat.common',    'c1b');
select tests.give('g.p1', 'cat.rare',      'r1');
select tests.give('g.p1', 'cat.legendary', 'l1');
select tests.give('g.p2', 'cat.common',    'c2');
select tests.give('g.p2', 'cat.legendary', 'l2');
select tests.give('g.p2', 'cat.epic',      'e2');
select tests.give('g.p3', 'cat.common',    'c3');
select tests.give('g.p4', 'cat.common',    'c4');
select tests.give('x.p1', 'cat.common',    'other');

-- -----------------------------------------------------------------------------
-- get_trade_status / get_trade_options avant toute offre
-- -----------------------------------------------------------------------------
select tests.login_as('g.p1');
select is(kollex.get_trade_status(), '{"trades_enabled": true, "offer_sent_today": false, "next_offer_at": null, "received_pending": 0}'::jsonb,
  'statut initial');
create temp table opt on commit drop as select kollex.get_trade_options(tests.id('g.p2'), tests.id('cat.common')) as j;
select is((select j -> 'blocked' from opt), 'null'::jsonb, 'Commune de p2 : échange possible');
select is((select j -> 'requested' ->> 'instance_id' from opt), tests.id('c2')::text, 'exemplaire demandé : celui de p2');
select is((select jsonb_array_length(j -> 'my_cards') from opt), 1, 'mes Communes : une carte (deux exemplaires)');
select is((select (j -> 'my_cards' -> 0 ->> 'copies_free')::int from opt), 2, 'deux exemplaires libres');
select is((select j -> 'blocked' ->> 'code' from (select kollex.get_trade_options(tests.id('g.p2'), tests.id('cat.legendary')) as j) x),
  'not_tradable', 'Légendaire : signalée non échangeable');
select is((select jsonb_array_length(j -> 'my_cards') from (select kollex.get_trade_options(tests.id('g.p2'), tests.id('cat.legendary')) as j) x),
  0, 'Légendaire : aucune carte proposée');
select throws_ok(format('select kollex.get_trade_options(%L, %L)', tests.id('g.p2'), tests.id('cat.rare')), 'P0001',
  'Ce joueur ne possède pas cette carte.', 'carte que le collègue n''a pas : refusé');
select throws_ok(format('select kollex.get_trade_options(%L, %L)', tests.id('x.p1'), tests.id('cat.common')), 'P0001',
  'Ce joueur est introuvable.', 'joueur d''un autre CSE : refusé');
select throws_ok(format('select kollex.get_trade_options(%L, %L)', tests.id('g.p1'), tests.id('cat.common')), 'P0001',
  'Ce joueur est introuvable.', 'moi-même : refusé');
select throws_ok(format('select kollex.get_trade_options(%L, %L)', tests.id('g.admin'), tests.id('cat.common')), 'P0001',
  'Ce joueur ne possède pas cette carte.', 'l''admin joue : c''est un collègue comme un autre (ici, sans la carte)');

-- -----------------------------------------------------------------------------
-- Offre : p1 propose c1 contre c2
-- -----------------------------------------------------------------------------
create temp table tr1 on commit drop as select (kollex.create_trade(tests.id('c1'), tests.id('c2')) ->> 'trade_id')::uuid as id;
grant select on tr1 to authenticated;
select is((kollex.get_trade_status() ->> 'offer_sent_today')::boolean, true, 'offre du jour envoyée');
select is((kollex.get_trade_status() ->> 'next_offer_at')::timestamptz, '2027-03-03 00:00:00+01'::timestamptz, 'prochaine offre : minuit (Paris)');
select is((select j -> 'blocked' ->> 'code' from (select kollex.get_trade_options(tests.id('g.p3'), tests.id('cat.common')) as j) x),
  'offer_sent', 'offre du jour déjà envoyée : signalé');
select is(jsonb_array_length(kollex.get_trades() -> 'sent'), 1, 'p1 : une offre envoyée');
select is(kollex.get_trades() -> 'sent' -> 0 -> 'give' ->> 'instance_id', tests.id('c1')::text, 'ma carte : c1');
select is(kollex.get_trades() -> 'sent' -> 0 -> 'get' ->> 'instance_id', tests.id('c2')::text, 'carte demandée : c2');
select is(kollex.get_trades() -> 'sent' -> 0 -> 'other' ->> 'display_name', 'P2 g', 'collègue : p2');
select is(kollex.get_locked_cards() -> 0 ->> 'locked', '1', 'ma carte verrouillée (1 exemplaire sur 2)');
select tests.logout();

-- Destinataire : offre reçue, notification.
select tests.login_as('g.p2');
select is((kollex.get_trade_status() ->> 'received_pending')::int, 1, 'p2 : une offre reçue');
select is(jsonb_array_length(kollex.get_trades() -> 'received'), 1, 'p2 : offre visible dans « reçues »');
select is(kollex.get_trades() -> 'received' -> 0 -> 'give' ->> 'instance_id', tests.id('c2')::text, 'p2 donnerait c2');
select is((select count(*)::int from kollex.notifications where type = 'trade_received' and payload ->> 'from_name' = 'P1 g'),
  1, 'notification « offre reçue »');
select tests.logout();

-- Un tiers ne voit rien.
select tests.login_as('g.p3');
select is(kollex.get_trades() -> 'received', '[]'::jsonb, 'p3 : ne voit pas l''offre des autres');
select is(kollex.get_trades() -> 'sent', '[]'::jsonb, 'p3 : aucune offre envoyée');
select is((select count(*)::int from kollex.trades), 0, 'p3 : la table ne montre pas les offres des autres');
select is((select j -> 'blocked' ->> 'code' from (select kollex.get_trade_options(tests.id('g.p2'), tests.id('cat.common')) as j) x),
  'locked', 'carte de p2 engagée : signalée verrouillée');
select is(kollex.get_locked_cards(tests.id('g.p2')) -> 0 ->> 'card_id', tests.id('cat.common')::text, 'pastille « Verrouillée » visible chez p2');
select tests.logout();

-- L'admin joue : il a ses propres échanges (aucun ici). Visiteur : refusé.
select tests.login_as('g.admin');
select is(kollex.get_trades() -> 'received', '[]'::jsonb, 'admin : ses échanges (aucun), pas ceux des autres');
select tests.logout();
select tests.login_anon();
select throws_ok('select kollex.get_trades()', '42501', null, 'visiteur : refusé');
select throws_ok(format('select kollex.get_locked_cards(%L)', tests.id('g.p1')), '42501', null, 'visiteur : get_locked_cards refusé');
select tests.logout();
select tests.login_as('x.p1');
select throws_ok(format('select kollex.get_locked_cards(%L)', tests.id('g.p1')), 'P0001', 'Ce joueur est introuvable.',
  'autre CSE : get_locked_cards refusé');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Suite d'échanges : acceptation, verrouillage pour tous, annulation, refus.
-- Note : une carte engagée est verrouillée, donc aucune seconde offre ne peut la
-- viser (vérifié ci-dessous) : l'annulation « en cascade » de respond_trade
-- est une sécurité supplémentaire, qu'aucun enchaînement d'actions ne déclenche.
-- -----------------------------------------------------------------------------
select tests.login_as('g.p3');
select lives_ok(format('select kollex.create_trade(%L, %L)', tests.id('c3'), tests.id('c1b')), 'p3 demande c1b à p1');
select tests.logout();
select tests.login_as('g.p1');
create temp table tr3 on commit drop as select (j ->> 'id')::uuid as id from jsonb_array_elements(kollex.get_trades() -> 'received') j;
select tests.logout();
-- p1 accepte : c1b part chez p3 ; c1b n'est dans aucune autre offre. Puis p2 accepte l'offre de p1.
select tests.login_as('g.p1');
select lives_ok(format('select kollex.respond_trade(%L, true)', (select id from tr3)), 'p1 accepte l''offre de p3');
select tests.logout();
select is((select count(*)::int from kollex.notifications where user_id = tests.id('g.p3') and type = 'trade_accepted'), 1,
  'p3 prévenu : offre acceptée');

select is((select owner_id from kollex.card_instances where id = tests.id('c3')), tests.id('g.p1'), 'c3 est maintenant chez p1');
select set_config('app.fake_now', '2027-03-03 10:00:00+01', true);
select tests.login_as('g.p4');
select lives_ok(format('select kollex.create_trade(%L, %L)', tests.id('c4'), tests.id('c3')), 'p4 demande c3 à p1');
select tests.logout();
select tests.give('g.p2', 'cat.common', 'c2x');
select tests.login_as('g.p1');
select throws_ok(format('select kollex.create_trade(%L, %L)', tests.id('c3'), tests.id('c2x')), 'P0001',
  'Une des deux cartes est déjà engagée dans une offre en attente.', 'c3 déjà engagée : pas de seconde offre dessus');
select tests.logout();

-- p2 accepte l'offre de p1 (c1 ↔ c2) : aucune autre offre ne vise c1 ou c2.
select tests.login_as('g.p2');
select lives_ok(format('select kollex.respond_trade(%L, true)', (select id from tr1)), 'p2 accepte l''offre de p1 (expire demain)');
select tests.logout();
select is((select count(*)::int from kollex.notifications where user_id = tests.id('g.p1') and type = 'trade_accepted' and payload ->> 'by_name' = 'P2 g'),
  1, 'p1 prévenu : offre acceptée par p2');

select tests.login_as('g.p4');
select lives_ok(format('select kollex.cancel_trade(%L)', (select (j ->> 'id')::uuid from jsonb_array_elements(kollex.get_trades() -> 'sent') j)),
  'p4 annule son offre');
select tests.logout();
select is((select count(*)::int from kollex.notifications where user_id = tests.id('g.p1') and type = 'trade_cancelled'), 1,
  'p1 prévenu : offre annulée par l''expéditeur');
select tests.login_as('g.p1');
select lives_ok(format('select kollex.create_trade(%L, %L)', tests.id('c2'), tests.id('c4')), 'p1 demande c4 (contre c2)');
select tests.logout();
select tests.give('g.p2', 'cat.common', 'c2y');
select tests.login_as('g.p3');
select throws_ok(format('select kollex.create_trade(%L, %L)', tests.id('c1b'), tests.id('c2')), 'P0001',
  'Une des deux cartes est déjà engagée dans une offre en attente.', 'carte engagée : verrouillée pour tous');
select tests.logout();
select tests.login_as('g.p4');
select lives_ok(format('select kollex.respond_trade(%L, false)', (select (j ->> 'id')::uuid from jsonb_array_elements(kollex.get_trades() -> 'received') j)),
  'p4 refuse');
select tests.logout();
select is((select count(*)::int from kollex.notifications where user_id = tests.id('g.p1') and type = 'trade_refused'), 1,
  'p1 prévenu : offre refusée');
select is((select count(*)::int from kollex.card_instances where locked and org_id = tests.id('g.org')), 0, 'refus : plus aucune carte verrouillée');

-- Jour suivant : p3 demande c2y à p2, qui accepte.
select set_config('app.fake_now', '2027-03-04 10:00:00+01', true);
select tests.give('g.p4', 'cat.common', 'c4b');
select tests.login_as('g.p3');
select lives_ok(format('select kollex.create_trade(%L, %L)', tests.id('c1b'), tests.id('c2y')), 'p3 demande c2y');
select tests.logout();
select tests.login_as('g.p2');
create temp table tr_p3 on commit drop as select (j ->> 'id')::uuid as id from jsonb_array_elements(kollex.get_trades() -> 'received') j;
select tests.logout();
select tests.login_as('g.p2');
select lives_ok(format('select kollex.respond_trade(%L, true)', (select id from tr_p3)), 'p2 accepte p3');
select tests.logout();
select is((select count(*)::int from kollex.quest_progress where quest_code = 'trade' and user_id in (tests.id('g.p2'), tests.id('g.p3'))
            and paris_day = '2027-03-04'), 2, 'quête « échange » validée pour les deux');

-- -----------------------------------------------------------------------------
-- Historique et expiration
-- -----------------------------------------------------------------------------
select tests.login_as('g.p1');
select ok(jsonb_array_length(kollex.get_trades() -> 'history') >= 3, 'p1 : historique (acceptées, annulée, refusée)');
select is((select count(*)::int from jsonb_array_elements(kollex.get_trades() -> 'history') j where j ->> 'status' = 'accepted'), 2,
  'p1 : deux échanges acceptés dans l''historique');
select tests.logout();

-- Expiration : une offre en attente depuis plus de 48 h est présentée « expirée », puis clôturée par la tâche.
select set_config('app.fake_now', '2027-03-05 10:00:00+01', true);
select tests.give('g.p1', 'cat.common', 'c1z');
select tests.login_as('g.p4');
select lives_ok(format('select kollex.create_trade(%L, %L)', tests.id('c4b'), tests.id('c1z')), 'p4 demande c1z');
select tests.logout();
select set_config('app.fake_now', '2027-03-07 11:00:00+01', true);
select tests.login_as('g.p4');
select is(kollex.get_trades() -> 'sent', '[]'::jsonb, 'après 48 h : plus dans « envoyées »');
select is(kollex.get_trades() -> 'history' -> 0 ->> 'status', 'expired', 'après 48 h : « expirée » dans l''historique');
select tests.logout();
select ok(kollex_private.expire_trades() >= 1, 'la tâche planifiée passe');
select is((select status from kollex.trades where from_user = tests.id('g.p4') and paris_day = '2027-03-05'), 'expired',
  'la tâche planifiée clôture l''offre');
select is((select count(*)::int from kollex.card_instances where locked and org_id = tests.id('g.org')), 0, 'expiration : cartes déverrouillées');
select is((select count(*)::int from kollex.notifications where user_id = tests.id('g.p4') and type = 'trade_expired'), 1,
  'p4 prévenu : offre expirée');

-- Notifications : chacun ne lit que les siennes.
select tests.login_as('g.p4');
select is((select count(*)::int from kollex.notifications where user_id <> tests.id('g.p4')), 0, 'p4 ne lit aucune notification d''un autre');
select tests.logout();

-- Fonctions internes : non appelables.
select ok(not has_function_privilege('authenticated', 'kollex_private.me()', 'EXECUTE'), 'me : interne');
select ok(not has_function_privilege('authenticated', 'kollex_private.instance_card(uuid)', 'EXECUTE'), 'instance_card : interne');
select ok(not has_function_privilege('authenticated', 'kollex_private.expire_trades()', 'EXECUTE'), 'expire_trades : interne');

select * from finish();
rollback;
