-- =============================================================================
-- KOLLEX K2b — Échanges (portage du test Kollex 30_trades)
-- =============================================================================
begin;
set local app.fake_now = '2027-03-01 10:00:00+01';  -- lundi
\ir fixtures/platform.psql
\ir fixtures/kollex.psql
select tests.make_game_org('g');
select no_plan();

-- Collections de départ.
select tests.give('g.p1', 'cat.common',    'c1');
select tests.give('g.p1', 'cat.rare',      'r1');
select tests.give('g.p1', 'cat.legendary', 'l1');
select tests.give('g.p1', 'cat.epic',      'e1');
select tests.give('g.p1', 'cat.epic',      'e1b');
select tests.give('g.p1', 'cat.common',    'c1b');
select tests.give('g.p2', 'cat.common',    'c2');
select tests.give('g.p2', 'cat.common',    'c2b');
select tests.give('g.p2', 'cat.common',    'c2c');
select tests.give('g.p2', 'cat.rare',      'r2');
select tests.give('g.p2', 'cat.legendary', 'l2');
select tests.give('g.p2', 'cat.epic',      'e2');
select tests.give('g.p2', 'cat.epic',      'e2b');
select tests.give('g.p3', 'cat.common',    'c3');
select tests.give('g.p3', 'cat.epic',      'e3');
select tests.give('g.p4', 'cat.common',    'c4');
select tests.give('a.m1', 'cat.common',    'other_org');

create function tests.trade(p_from text, p_off text, p_req text) returns text
language plpgsql as $$
begin
  perform tests.login_as(p_from);
  return format('select kollex.create_trade(%L, %L)', tests.id(p_off), tests.id(p_req));
end $$;
grant execute on function tests.trade(text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Refus
-- -----------------------------------------------------------------------------
select tests.login_as('g.p1');
select throws_ok(format('select kollex.create_trade(%L, %L)', tests.id('c1'), tests.id('r2')),
  'P0001', 'Les deux cartes doivent être de la même rareté.', 'raretés différentes : refusé');
select throws_ok(format('select kollex.create_trade(%L, %L)', tests.id('l1'), tests.id('l2')),
  'P0001', 'Les cartes « Légendaire » ne s''échangent pas.', 'Légendaire : refusé');
select throws_ok(format('select kollex.create_trade(%L, %L)', tests.id('c2'), tests.id('c1')),
  'P0001', 'La carte proposée ne vous appartient pas.', 'proposer la carte d''un autre : refusé');
select throws_ok(format('select kollex.create_trade(%L, %L)', tests.id('c1'), tests.id('c1b')),
  'P0001', 'La carte demandée doit appartenir à un autre joueur de votre CSE.', 'demander sa propre carte : refusé');
select throws_ok(format('select kollex.create_trade(%L, %L)', tests.id('c1'), tests.id('other_org')),
  'P0001', 'La carte demandée doit appartenir à un autre joueur de votre CSE.', 'demander une carte d''un autre CSE : refusé');

-- -----------------------------------------------------------------------------
-- Offre, limite d'une offre par jour, acceptation
-- -----------------------------------------------------------------------------
select lives_ok(format('select kollex.create_trade(%L, %L)', tests.id('c1'), tests.id('c2')), 'offre Commune contre Commune envoyée');
select throws_ok(format('select kollex.create_trade(%L, %L)', tests.id('e1'), tests.id('e2')),
  'P0001', 'Vous avez déjà envoyé une offre d''échange aujourd''hui. Revenez demain !', 'deuxième offre envoyée le même jour : refusée');
select tests.logout();

select ok((select bool_and(locked) from kollex.card_instances where id in (tests.id('c1'), tests.id('c2'))), 'les deux cartes sont verrouillées');
insert into tests.ids (key, id) select 't1', id from kollex.trades where from_user = tests.id('g.p1');

select tests.login_as('g.p3');
select throws_ok(format('select kollex.create_trade(%L, %L)', tests.id('c3'), tests.id('c2')),
  'P0001', 'Une des deux cartes est déjà engagée dans une offre en attente.', 'carte verrouillée : pas de seconde offre dessus');
select throws_ok(format('select kollex.respond_trade(%L, true)', tests.id('t1')),
  'P0001', 'Seul le destinataire peut répondre à cette offre.', 'seul le destinataire répond');
select tests.logout();

select tests.login_as('g.p2');
select throws_ok(format('select kollex.cancel_trade(%L)', tests.id('t1')),
  'P0001', 'Seul l''expéditeur peut annuler cette offre.', 'seul l''expéditeur annule');
select lives_ok(format('select kollex.respond_trade(%L, true)', tests.id('t1')), 'le destinataire accepte');
select tests.logout();

select is((select owner_id from kollex.card_instances where id = tests.id('c1')), tests.id('g.p2'), 'échange : la carte de p1 est chez p2');
select is((select owner_id from kollex.card_instances where id = tests.id('c2')), tests.id('g.p1'), 'échange : la carte de p2 est chez p1');
select ok((select not bool_or(locked) from kollex.card_instances where id in (tests.id('c1'), tests.id('c2'))), 'échange : cartes déverrouillées');
select is((select count(*)::int from kollex.instance_history where trade_id = tests.id('t1')), 2, 'échange : historique écrit pour les deux cartes');
select is((select count(*)::int from kollex.quest_progress where quest_code = 'trade' and user_id in (tests.id('g.p1'), tests.id('g.p2'))), 2,
  'échange : quête validée pour les deux joueurs');

-- Plusieurs offres reçues le même jour : toutes acceptables.
select lives_ok(tests.trade('g.p3', 'c3', 'c2b'), 'p3 propose un échange à p2');
select tests.logout();
select lives_ok(tests.trade('g.p4', 'c4', 'c2c'), 'p4 propose aussi un échange à p2');
select tests.logout();
select tests.login_as('g.p2');
select lives_ok(format('select kollex.respond_trade(%L, true)', (select id from kollex.trades where from_user = tests.id('g.p3'))), 'p2 accepte la première offre reçue');
select lives_ok(format('select kollex.respond_trade(%L, true)', (select id from kollex.trades where from_user = tests.id('g.p4'))), 'p2 accepte la seconde offre reçue');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Épiques : 1 échange par semaine (lundi-dimanche, Paris)
-- -----------------------------------------------------------------------------
select set_config('app.fake_now', '2027-03-02 10:00:00+01', true);  -- mardi
select lives_ok(tests.trade('g.p1', 'e1', 'e2'), 'mardi : p1 propose une Épique à p2');
select tests.logout();
select tests.login_as('g.p2');
select lives_ok(format('select kollex.respond_trade(%L, true)', (select id from kollex.trades where from_user = tests.id('g.p1') and paris_day = '2027-03-02')),
  'p2 accepte l''échange d''Épiques');
select tests.logout();

select set_config('app.fake_now', '2027-03-03 10:00:00+01', true);  -- mercredi
select throws_ok(tests.trade('g.p1', 'e1b', 'e3'),
  'P0001', 'Vous avez déjà atteint la limite de 1 échange(s) de carte « Épique » cette semaine.',
  'deuxième Épique de la semaine (expéditeur) : refusée');
select tests.logout();
select lives_ok(tests.trade('g.p3', 'e3', 'e2b'), 'p3 propose une Épique à p2 (pas encore à sa limite)');
select tests.logout();
select tests.login_as('g.p2');
select throws_ok(format('select kollex.respond_trade(%L, true)', (select id from kollex.trades where from_user = tests.id('g.p3') and paris_day = '2027-03-03')),
  'P0001', 'Vous avez déjà atteint la limite de 1 échange(s) de carte « Épique » cette semaine.',
  'deuxième Épique de la semaine (destinataire) : refusée à l''acceptation');
select lives_ok(format('select kollex.respond_trade(%L, false)', (select id from kollex.trades where from_user = tests.id('g.p3') and paris_day = '2027-03-03')),
  'le destinataire peut refuser');
select tests.logout();
select ok((select not bool_or(locked) from kollex.card_instances where id in (tests.id('e3'), tests.id('e2b'))), 'refus : cartes déverrouillées');

select set_config('app.fake_now', '2027-03-08 00:00:00+01', true);  -- lundi suivant, minuit
select lives_ok(tests.trade('g.p1', 'e1b', 'e3'), 'nouvelle semaine : nouvelle Épique possible');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Annulation, expiration, échanges désactivés
-- -----------------------------------------------------------------------------
select set_config('app.fake_now', '2027-03-09 10:00:00+01', true);
-- (après les échanges précédents, p4 possède c2c et p1 possède c1b)
select lives_ok(tests.trade('g.p4', 'c2c', 'c1b'), 'p4 propose un échange');
select lives_ok(format('select kollex.cancel_trade(%L)', (select id from kollex.trades where from_user = tests.id('g.p4') and paris_day = '2027-03-09')),
  'l''expéditeur annule son offre');
select throws_ok(tests.trade('g.p4', 'c2c', 'c1b'),
  'P0001', 'Vous avez déjà envoyé une offre d''échange aujourd''hui. Revenez demain !', 'une offre annulée compte quand même pour la journée');
select tests.logout();
select ok((select not bool_or(locked) from kollex.card_instances where id in (tests.id('c2c'), tests.id('c1b'))), 'annulation : cartes déverrouillées');

-- p1 a une offre d'Épique en attente depuis le 8 mars à minuit : elle expire après 48 h.
select set_config('app.fake_now', '2027-03-10 00:01:00+01', true);
select ok(kollex_private.expire_trades() >= 1, 'expiration : les offres de plus de 48 h sont expirées');
select is((select count(*)::int from kollex.trades where org_id = tests.id('g.org') and status = 'pending'), 0, 'expiration : plus aucune offre en attente dans le CSE');
select is((select status from kollex.trades where from_user = tests.id('g.p1') and paris_day = '2027-03-08'), 'expired', 'statut « expired »');
select ok((select not bool_or(locked) from kollex.card_instances where id in (tests.id('e1b'), tests.id('e3'))), 'expiration : cartes déverrouillées');

-- Réglage des échanges par l'admin : fonction en K2d ; ici directement en base.
update kollex.org_state set trades_enabled = false where org_id = tests.id('g.org');
select throws_ok(tests.trade('g.p2', 'c1', 'c3'), 'P0001', 'Les échanges sont désactivés dans votre CSE.', 'échanges désactivés : refusé');
select tests.logout();
update kollex.org_state set trades_enabled = true where org_id = tests.id('g.org');

-- -----------------------------------------------------------------------------
-- Jeton : connexion + paquet + échange le même jour (portage de 50_tokens_badges)
-- -----------------------------------------------------------------------------
select set_config('app.fake_now', '2027-03-12 10:00:00+01', true);
select tests.give('g.p3', 'cat.common', 'c3t');
update kollex.org_state set trades_enabled = true where org_id = tests.id('g.org');
select tests.login_as('g.p1');
select is((kollex.record_login() ->> 'token_awarded')::boolean, false, 'connexion seule : pas de jeton');
select is((kollex.open_pack() ->> 'token_awarded')::boolean, false, 'connexion + paquet : toujours pas de jeton');
select lives_ok(format('select kollex.create_trade(%L, %L)', tests.id('c2'), tests.id('c3t')), 'p1 propose un échange');
select tests.logout();
select tests.login_as('g.p3');
select lives_ok(format('select kollex.respond_trade(%L, true)', (select id from kollex.trades where from_user = tests.id('g.p1') and paris_day = '2027-03-12')), 'p3 accepte');
select tests.logout();
select is((select count(*)::int from kollex.token_ledger where user_id = tests.id('g.p1') and paris_day = '2027-03-12'), 1, '3 quêtes faites : 1 jeton');
select is((select count(*)::int from kollex.token_ledger where user_id = tests.id('g.p3') and paris_day = '2027-03-12'), 0, 'p3 (seulement la quête échange) : pas de jeton');

-- -----------------------------------------------------------------------------
-- L'admin du CSE échange comme les autres (décision du 13/12/2026)
-- -----------------------------------------------------------------------------
select set_config('app.fake_now', '2027-03-15 10:00:00+01', true);
select tests.give('g.admin', 'cat.common', 'cadm');
select tests.give('g.p3', 'cat.common', 'c3z');
select lives_ok(tests.trade('g.admin', 'cadm', 'c3z'), 'l''admin propose un échange');
select tests.logout();
select tests.login_as('g.p3');
select lives_ok(format('select kollex.respond_trade(%L, true)', (select id from kollex.trades where from_user = tests.id('g.admin'))), 'p3 accepte l''offre de l''admin');
select tests.logout();
select is((select owner_id from kollex.card_instances where id = tests.id('cadm')), tests.id('g.p3'), 'échange avec l''admin effectué');

-- -----------------------------------------------------------------------------
-- Départ d'un membre : ses offres en attente sont annulées, l'autre carte libérée
-- -----------------------------------------------------------------------------
select set_config('app.fake_now', '2027-03-16 10:00:00+01', true);
select tests.give('g.p4', 'cat.common', 'c4z');
select tests.give('g.p2', 'cat.common', 'c2z');
select lives_ok(tests.trade('g.p4', 'c4z', 'c2z'), 'p4 propose un échange à p2');
select tests.logout();
select ok((select locked from kollex.card_instances where id = tests.id('c2z')), 'la carte de p2 est verrouillée');
select tests.login_as('g.admin');
select lives_ok(format('select platform.remove_member(%L)', tests.id('g.p4')), 'l''admin retire p4 du CSE');
select tests.logout();
select is((select status from kollex.trades where paris_day = '2027-03-16' and org_id = tests.id('g.org')), 'cancelled',
  'départ : son offre en attente est annulée');
select ok(not (select locked from kollex.card_instances where id = tests.id('c2z')), 'départ : la carte de p2 est libérée');
select ok(exists (select 1 from kollex.notifications where user_id = tests.id('g.p2') and type = 'trade_cancelled'
                   and payload ->> 'reason' = 'member_left'), 'départ : p2 est prévenu');
select is((select count(*)::int from kollex.card_instances where owner_id = tests.id('g.p4')), 0, 'départ : les cartes de p4 sont supprimées');

-- Suppression du CSE entier : aucune erreur (pas de notification vers un CSE disparu).
select lives_ok(format('delete from platform.organizations where id = %L', tests.id('g.org')), 'suppression du CSE avec des échanges');

-- Tâche planifiée.
select is((select schedule from cron.job where jobname = 'kollex_expire_trades'), '*/15 * * * *', 'tâche kollex_expire_trades toutes les 15 minutes');

select * from finish();
rollback;
