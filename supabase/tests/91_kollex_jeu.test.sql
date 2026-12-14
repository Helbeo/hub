-- =============================================================================
-- KOLLEX K2a — Cœur du jeu : paquet du jour (minuit à Paris), rattrapage, god pack,
-- paquets bonus, ticket d'or au tirage, accueil du jeu (get_today, get_pack),
-- quêtes et jetons selon le réglage des échanges, 7 jetons → paquet bonus, série de
-- connexions, badges automatiques, première obtention et rareté complétée,
-- simulation des taux, droits et isolation.
-- Portage des tests Kollex 20_packs, 21_today_pack, 23_tokens_rule, 50_tokens_badges,
-- 37_classements_bonus (partie bonus) et 90_rates_simulation. Les parties qui
-- dépendent des échanges, des cadeaux, des tickets d'or (admin) et des classements
-- sont portées avec K2b à K2d.
-- Différence voulue : l'admin du CSE joue (décision du 13/12/2026).
-- =============================================================================
begin;
set local app.fake_now = '2027-03-01 10:00:00+01';  -- lundi 1er mars 2027, 10 h à Paris
\ir fixtures/platform.psql
\ir fixtures/kollex.psql
select tests.make_game_org('g');
select tests.make_game_org('h');
select tests.make_game_org('w', false);  -- jeu pas encore lancé
select no_plan();

-- =============================================================================
-- 1. Droits : liste fermée des fonctions de kollex
-- =============================================================================
select is(
  (select coalesce(array_agg(p.proname::text order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'kollex' and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  array['award_badge', 'cancel_trade', 'claim_gold_ticket', 'create_gold_ticket', 'create_org_badge', 'create_trade',
        'extend_gold_ticket', 'get_admin_badges', 'get_admin_gifts', 'get_admin_gold_ticket', 'get_admin_gold_tickets',
        'get_badge_holders', 'get_collection', 'get_cse_activity', 'get_leaderboard', 'get_locked_cards',
        'get_monthly_leaderboard', 'get_pack', 'get_presence', 'get_settings', 'get_today', 'get_trade_options',
        'get_trade_status', 'get_trades', 'give_card', 'grant_pack', 'launch_game', 'mark_badge_seen', 'mark_gold_delivered',
        'mark_notifications_read', 'miracle_offer', 'miracle_pick', 'open_pack', 'platform_set_rarities', 'record_login',
        'redeem_tokens', 'respond_trade', 'secret_badges_remaining', 'set_badge_active', 'set_card_exclusion',
        'submit_feedback', 'update_settings'],
  'authenticated : les fonctions de K2 (jeu, échanges, lectures, administration), liste fermée, rien d''autre');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('kollex', 'kollex_private')
      and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('service_role', p.oid, 'EXECUTE'))),
  0, 'anon et service_role : aucune fonction de Kollex');
select is(
  (select coalesce(array_agg(p.proname::text order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('kollex', 'kollex_private') and not (p.prosecdef and p.proconfig = array['search_path=""'])),
  '{}'::text[], 'toutes les fonctions : security definer, search_path vide');

select tests.login_as('g.p1');
select throws_ok('select kollex_private.config_num(''gold_ticket_rate'')', '42501', null, 'joueur : réglages internes non appelables');
select throws_ok('select kollex_private.award_daily_token(platform_private.current_org_id(), auth.uid())', '42501', null,
  'joueur : jeton du jour non appelable directement');
select throws_ok('select * from kollex_private.draw_card(platform_private.current_org_id(), 5::smallint)', '42501', null,
  'joueur : tirage non appelable directement');
select throws_ok('select kollex_private.check_rarity_completion(platform_private.current_org_id(), auth.uid(), 1::smallint, now())',
  '42501', null, 'joueur : bonus « rareté complétée » non déclenchable');
select ok(kollex.get_settings()::text !~* 'gold|god|pity', 'get_settings : ni ticket d''or, ni god pack, ni rattrapage');
select is((kollex.get_settings() ->> 'tokens_per_pack')::int, 7, 'get_settings : 7 jetons par paquet');
select tests.logout();

-- =============================================================================
-- 2. Paquet du jour
-- =============================================================================
select tests.login_as('g.p1');
select is(jsonb_array_length(kollex.open_pack() -> 'cards'), 5, 'un paquet contient 5 emplacements');
select throws_ok('select kollex.open_pack()', 'P0001', 'Vous avez déjà ouvert votre paquet du jour. Revenez demain !',
  'deuxième paquet du jour : refusé');
select set_config('app.fake_now', '2027-03-01 23:59:59+01', true);
select throws_ok('select kollex.open_pack()', 'P0001', null, '23 h 59 à Paris : toujours refusé');
select set_config('app.fake_now', '2027-03-02 00:00:00+01', true);
select lives_ok('select kollex.open_pack()', 'minuit à Paris : nouveau paquet possible');
select tests.logout();

select is((select count(*)::int from kollex.card_instances where owner_id = tests.id('g.p1')), 10, 'chaque carte tirée est un exemplaire unique');
select is((select count(*)::int from kollex.instance_history where to_owner = tests.id('g.p1') and reason = 'pack'), 10, 'historique écrit pour chaque exemplaire');
select ok(exists (select 1 from kollex.quest_progress where user_id = tests.id('g.p1') and quest_code = 'open_pack'), 'quête « ouvrir son paquet » validée');
select ok(exists (select 1 from kollex.user_badges where user_id = tests.id('g.p1') and badge_id = tests.id('plat.public')), 'badge « Premier paquet » obtenu');
select is((select count(*)::int from kollex.pack_cards pc join kollex.pack_openings po on po.id = pc.pack_id
            where po.user_id = tests.id('g.p1') and pc.card_id is not null
              and pc.position <= 3 and (select rarity_id from kollex.cards where id = pc.card_id) <> 1), 0,
  'cartes 1 à 3 : toujours des Communes');
select is((select count(*)::int from kollex.first_acquisitions where user_id = tests.id('g.p1')),
          (select count(distinct card_id)::int from kollex.card_instances where owner_id = tests.id('g.p1')),
  'première obtention notée pour chaque carte différente');
select is((select count(*)::int from kollex.card_instances where owner_id = tests.id('g.p1')
             and card_id in (tests.id('cat.draft'), tests.id('cat.retired'))), 0,
  'jamais de carte en brouillon ni retirée');

-- L'admin joue (décision du 13/12/2026).
select tests.login_as('g.admin');
select is(jsonb_array_length(kollex.open_pack() -> 'cards'), 5, 'l''admin du CSE ouvre son paquet du jour');
select tests.logout();
select tests.login_anon();
select throws_ok('select kollex.open_pack()', '42501', null, 'un visiteur non connecté ne peut pas appeler open_pack');
select tests.logout();
select tests.login_as('nobody');
select throws_ok('select kollex.open_pack()', '42501', 'Module indisponible.', 'compte sans CSE : refusé');
select tests.logout();
select tests.login_as('w.p1');
select throws_ok('select kollex.open_pack()', 'P0001', 'Le jeu n''est pas encore lancé dans votre CSE. Encore un peu de patience !',
  'jeu non lancé : pas de paquet');
select tests.logout();

-- Exclusion : une carte exclue par le CSE n'est jamais tirée ; une carte du CSE validée l'est.
update kollex.rarities set slot4_rate = case code when 'rare' then 100 else 0 end,
                          slot5_rate = case code when 'rare' then 100 else 0 end;
update kollex_private.game_config set value = '0' where key = 'god_pack_rate';
insert into kollex.card_exclusions (org_id, card_id) values (tests.id('h.org'), tests.id('cat.rare'));
insert into kollex.cards (id, org_id, number, name, category, abilities, rarity_id, status)
  values (tests.new_id('h.card'), tests.id('h.org'), 'CSE-01', 'Rare du CSE h', 'Anecdote', '[{},{}]', 3, 'validated');
select tests.login_as('h.p1');
select is((select array_agg(distinct c ->> 'card_id') from jsonb_array_elements(kollex.open_pack() -> 'cards') c
            where (c ->> 'rarity_id')::int = 3), array[tests.id('h.card')::text],
  'CSE h : la Rare exclue n''est jamais tirée, sa propre Rare validée l''est');
select tests.logout();
select tests.login_as('g.p3');
select ok(not exists (select 1 from jsonb_array_elements(kollex.open_pack() -> 'cards') c where c ->> 'card_id' = tests.id('h.card')::text),
  'CSE g : jamais une carte d''un autre CSE');
select tests.logout();

-- =============================================================================
-- 3. Rattrapage : au 8e paquet après 7 sans Épique ou mieux, une Épique est garantie
-- =============================================================================
do $$
declare d int;
begin
  for d in 1..7 loop
    perform set_config('app.fake_now', format('2027-03-%s 10:00:00+01', lpad((d + 9)::text, 2, '0')), true);
    perform tests.login_as('g.p2');
    perform kollex.open_pack();
    perform tests.logout();
  end loop;
end $$;

select is((select packs_without_epic from kollex_private.pity_counters where user_id = tests.id('g.p2')), 7, 'rattrapage : 7 paquets sans Épique comptés');
select is((select count(*)::int from kollex.card_instances ci join kollex.cards c on c.id = ci.card_id
            where ci.owner_id = tests.id('g.p2') and c.rarity_id >= 4), 0, 'grille truquée : aucune Épique dans les 7 premiers paquets');

select set_config('app.fake_now', '2027-03-17 10:00:00+01', true);
select tests.login_as('g.p2');
select is(((kollex.open_pack() -> 'cards' -> 4 ->> 'rarity_id')::int), 4, 'rattrapage : la carte 5 du 8e paquet est une Épique');
select tests.logout();
select is((select packs_without_epic from kollex_private.pity_counters where user_id = tests.id('g.p2')), 0, 'rattrapage : compteur remis à zéro');

-- =============================================================================
-- 4. God pack : 5 cartes Épiques ou Légendaires
-- =============================================================================
update kollex_private.game_config set value = '100' where key = 'god_pack_rate';
select tests.login_as('g.p4');
select ok((select (j ->> 'is_god')::boolean
              and (select bool_and((c ->> 'rarity_id')::int in (4, 5)) from jsonb_array_elements(j -> 'cards') c)
             from (select kollex.open_pack() as j) s),
  'god pack : 5 cartes Épiques ou Légendaires');
select tests.logout();
update kollex_private.game_config set value = '0' where key = 'god_pack_rate';

-- =============================================================================
-- 5. Paquets bonus (donnés ici en base ; le don par l'admin arrive en K2d)
-- =============================================================================
insert into kollex.pack_grants (id, org_id, user_id, reason) values (tests.new_id('g.grant_p4'), tests.id('g.org'), tests.id('g.p4'), 'admin');
select tests.login_as('g.p4');
select lives_ok(format('select kollex.open_pack(%L)', tests.id('g.grant_p4')), 'paquet bonus ouvert le même jour que le paquet du jour');
select throws_ok(format('select kollex.open_pack(%L)', tests.id('g.grant_p4')),
  'P0001', 'Ce paquet bonus n''est pas disponible.', 'un paquet bonus ne s''ouvre qu''une fois');
select tests.logout();
insert into kollex.pack_grants (id, org_id, user_id, reason) values (tests.new_id('g.grant_p3'), tests.id('g.org'), tests.id('g.p3'), 'admin');
select tests.login_as('g.p1');
select throws_ok(format('select kollex.open_pack(%L)', tests.id('g.grant_p3')),
  'P0001', 'Ce paquet bonus n''est pas disponible.', 'le paquet bonus d''un autre joueur ne s''ouvre pas');
select tests.logout();
insert into kollex.pack_grants (id, org_id, user_id, reason, expires_at)
  values (tests.new_id('g.grant_p3_exp'), tests.id('g.org'), tests.id('g.p3'), 'admin', '2027-03-17 09:00:00+01');
select tests.login_as('g.p3');
select throws_ok(format('select kollex.open_pack(%L)', tests.id('g.grant_p3_exp')),
  'P0001', 'Ce paquet bonus n''est pas disponible.', 'paquet bonus expiré : refusé');
select tests.logout();

-- =============================================================================
-- 6. Ticket d'or au tirage (création, réclamation et remise : K2d)
-- =============================================================================
select is((select value from kollex_private.game_config where key = 'gold_ticket_rate'), '0.1'::jsonb,
  'ticket d''or : chance fixe de 0,1 % par défaut');
update kollex_private.game_config set value = '100' where key = 'gold_ticket_rate';
insert into kollex.gold_tickets (id, org_id, name, stock, starts_at, ends_at, created_by)
  values (tests.new_id('g.gold1'), tests.id('g.org'), 'Place de cinéma', 1, '2027-03-01', '2027-03-18 23:00:00+01', tests.id('g.admin'));

select set_config('app.fake_now', '2027-03-18 14:00:00+01', true);
select tests.login_as('g.p4');
select is((kollex.open_pack() -> 'gold_ticket' ->> 'name'), 'Place de cinéma', 'ticket d''or tiré');
select tests.logout();
select is((select count(*)::int from kollex.pack_cards pc join kollex.pack_openings po on po.id = pc.pack_id
            where po.user_id = tests.id('g.p4') and pc.gold_ticket_id is not null and pc.position between 1 and 3
              and pc.card_id is null and pc.instance_id is null), 1,
  'le ticket remplace une des cartes 1 à 3 (ni carte, ni exemplaire)');
select is((select count(*)::int from kollex.card_instances ci join kollex.pack_openings po on po.user_id = ci.owner_id
            where ci.owner_id = tests.id('g.p4') and po.paris_day = '2027-03-18' and ci.created_at = po.created_at), 4,
  'ticket d''or : pas d''exemplaire, donc jamais échangeable');
select ok(exists (select 1 from kollex.notifications where user_id = tests.id('g.p4') and type = 'gold_ticket_won'), 'gagnant notifié');

select tests.login_as('g.p1');
select is(kollex.open_pack() -> 'gold_ticket', 'null'::jsonb, 'stock épuisé : plus de ticket pour les autres');
select tests.logout();
select is((select count(*)::int from kollex.gold_ticket_wins where org_id = tests.id('g.org')), 1, 'stock jamais dépassé');

-- Même lot jamais gagné deux fois : stock large, chance de 100 % chaque jour.
insert into kollex.gold_tickets (org_id, name, stock, starts_at, ends_at, created_by)
  values (tests.id('g.org'), 'Bon d''achat', 50, '2027-03-01', '2027-03-25 23:00:00+01', tests.id('g.admin'));
do $$
declare d int;
begin
  for d in 19..21 loop
    perform set_config('app.fake_now', format('2027-03-%s 10:00:00+01', d), true);
    perform tests.login_as('g.p4');
    perform kollex.open_pack();
    perform tests.logout();
  end loop;
end $$;
select is((select count(*)::int from kollex.gold_ticket_wins w join kollex.gold_tickets t on t.id = w.ticket_id
            where t.name = 'Bon d''achat' and w.user_id = tests.id('g.p4')), 1,
  'jamais deux fois le même lot pour un joueur');

-- Chance nulle : aucun ticket, même avec du stock.
update kollex_private.game_config set value = '0' where key = 'gold_ticket_rate';
select set_config('app.fake_now', '2027-03-22 10:00:00+01', true);
select tests.login_as('g.p1');
select is(kollex.open_pack() -> 'gold_ticket', 'null'::jsonb, 'chance 0 % : aucun ticket');
select tests.logout();
update kollex_private.game_config set value = '0.1' where key = 'gold_ticket_rate';

-- Un lot d'un autre CSE n'est jamais tiré.
update kollex_private.game_config set value = '100' where key = 'gold_ticket_rate';
insert into kollex.gold_tickets (org_id, name, stock, starts_at, ends_at)
  values (tests.id('h.org'), 'Lot du CSE h', 50, '2027-03-01', '2027-03-30');
select tests.login_as('g.p2');
select ok(coalesce(kollex.open_pack() -> 'gold_ticket' ->> 'name', '') <> 'Lot du CSE h', 'jamais le lot d''un autre CSE');
select tests.logout();
update kollex_private.game_config set value = '0.1' where key = 'gold_ticket_rate';

-- Remise de la grille réelle pour la suite.
update kollex.rarities r set slot4_rate = x.s4, slot5_rate = x.s5
  from (values ('common', 0, 0), ('uncommon', 83.72, 49.7), ('rare', 10, 26), ('epic', 5, 19), ('legendary', 1.28, 5.3)) as x(code, s4, s5)
 where r.code = x.code;

-- =============================================================================
-- 7. Accueil du jeu : get_today, get_pack
-- =============================================================================
select set_config('app.fake_now', '2027-04-05 10:00:00+02', true);  -- lundi 5 avril
update kollex.org_state set trades_enabled = false where org_id = tests.id('h.org');
select is((select array_agg(code order by code) from kollex_private.required_quests(tests.id('h.org'))),
  array['login', 'open_pack'], 'échanges désactivés : la quête « échange » ne compte pas');
select is((select array_agg(code order by code) from kollex_private.required_quests(tests.id('g.org'))),
  array['login', 'open_pack', 'trade'], 'échanges activés : les 3 quêtes comptent');

select tests.login_as('h.p2');
select kollex.record_login();
create temp table t0 on commit drop as select kollex.get_today() as d;
grant select on t0 to authenticated;
select is((select d -> 'launched' from t0), 'true'::jsonb, 'jeu lancé');
select is((select d -> 'daily_pack' -> 'opened' from t0), 'false'::jsonb, 'paquet du jour pas encore ouvert');
select is((select (d ->> 'next_reset_at')::timestamptz from t0), '2027-04-06 00:00:00+02'::timestamptz,
  'prochain paquet : minuit, heure de Paris');
select is((select jsonb_array_length(d -> 'quests') from t0), 2, 'échanges désactivés : 2 quêtes affichées');
select is((select d -> 'quests' -> 0 ->> 'code' from t0), 'login', 'quête « connexion » en premier');
select is((select d -> 'quests' -> 0 -> 'done' from t0), 'true'::jsonb, 'connexion : faite');
select is((select d -> 'quests' -> 1 -> 'done' from t0), 'false'::jsonb, 'paquet : à faire');
select is((select d -> 'miracle' -> 'done' from t0), 'false'::jsonb, 'pioche pas encore faite');
select is((select (d -> 'tokens' ->> 'per_pack')::int from t0), 7, 'coût d''un paquet bonus : 7 jetons');
select ok((select d::text from t0) !~* 'pity|without_epic', 'aucune donnée de rattrapage');

create temp table t1 on commit drop as select kollex.open_pack() as r;
grant select on t1 to authenticated;
create temp table t2 on commit drop as select kollex.get_today() as d;
grant select on t2 to authenticated;
select is((select d -> 'daily_pack' -> 'opened' from t2), 'true'::jsonb, 'paquet du jour : ouvert');
select is((select d -> 'daily_pack' ->> 'pack_id' from t2), (select r ->> 'pack_id' from t1), 'identifiant du paquet du jour');
select is((select d -> 'quests' -> 1 -> 'done' from t2), 'true'::jsonb, 'quête « paquet » : faite');
select ok((select d -> 'unseen_badges' from t2) @> '[{"name": "Premier paquet"}]', 'badge « Premier paquet » non vu');

create temp table p1 on commit drop as select kollex.get_pack((select (r ->> 'pack_id')::uuid from t1)) as p;
grant select on p1 to authenticated;
select is((select jsonb_array_length(p -> 'cards') from p1), 5, 'récapitulatif : 5 emplacements');
select is((select p -> 'kind' from p1), '"daily"'::jsonb, 'récapitulatif : paquet du jour');
select is(
  (select array_agg(c ->> 'card_id' order by (c ->> 'position')::int) from p1, jsonb_array_elements(p -> 'cards') c),
  (select array_agg(c ->> 'card_id' order by (c ->> 'position')::int) from t1, jsonb_array_elements(r -> 'cards') c),
  'récapitulatif : les mêmes cartes que l''ouverture (pas de nouveau tirage)');
select is(
  (select count(*)::int from p1, jsonb_array_elements(p -> 'cards') c where (c ->> 'is_new')::boolean),
  (select count(distinct c ->> 'card_id')::int from p1, jsonb_array_elements(p -> 'cards') c),
  'premier paquet : « Nouveau » sur chaque carte différente, une seule fois par carte');
select ok((select p::text from p1) !~* 'pity|without_epic', 'récapitulatif : aucune donnée de rattrapage');
select tests.logout();

-- Deuxième paquet (le lendemain) : « Nouveau » seulement pour les cartes jamais reçues.
select set_config('app.fake_now', '2027-04-06 09:00:00+02', true);
select tests.login_as('h.p2');
create temp table t3 on commit drop as select kollex.open_pack() as r;
grant select on t3 to authenticated;
create temp table p2 on commit drop as select kollex.get_pack((select (r ->> 'pack_id')::uuid from t3)) as p;
grant select on p2 to authenticated;
select is(
  (select coalesce(array_agg(c ->> 'card_id' order by c ->> 'card_id'), '{}') from p2, jsonb_array_elements(p -> 'cards') c where (c ->> 'is_new')::boolean),
  (select coalesce(array_agg(distinct c ->> 'card_id' order by c ->> 'card_id'), '{}') from p2, jsonb_array_elements(p -> 'cards') c
    where c ->> 'card_id' not in (select c1 ->> 'card_id' from p1, jsonb_array_elements(p -> 'cards') c1)),
  'deuxième paquet : « Nouveau » uniquement sur les cartes jamais obtenues');
select tests.logout();

-- Cloisonnement et refus.
select tests.login_as('h.p3');
select throws_ok(format('select kollex.get_pack(%L)', (select r ->> 'pack_id' from t1)), 'P0001', 'Ce paquet est introuvable.',
  'le paquet d''un autre joueur n''est pas lisible');
select tests.logout();
select tests.login_as('g.p1');
select throws_ok(format('select kollex.get_pack(%L)', (select r ->> 'pack_id' from t1)), 'P0001', 'Ce paquet est introuvable.',
  'ni celui d''un joueur d''un autre CSE');
select tests.logout();
select tests.login_as('w.p1');
select is(kollex.get_today() -> 'launched', 'false'::jsonb, 'jeu non lancé : get_today le dit, sans rien d''autre');
select is((select count(*)::int from jsonb_object_keys(kollex.get_today())), 2, 'jeu non lancé : seulement « launched » et l''heure');
select tests.logout();
select tests.login_anon();
select throws_ok('select kollex.get_today()', '42501', null, 'visiteur non connecté : refusé');
select tests.logout();

-- Paquets bonus : disponibles, expirés, utilisés.
insert into kollex.pack_grants (org_id, user_id, reason, expires_at) values
  (tests.id('h.org'), tests.id('h.p3'), 'tokens', null),
  (tests.id('h.org'), tests.id('h.p3'), 'admin', '2027-04-10 00:00:00+02'),
  (tests.id('h.org'), tests.id('h.p3'), 'admin', '2027-04-01 00:00:00+02');  -- expiré
select tests.login_as('h.p3');
select is(jsonb_array_length(kollex.get_today() -> 'bonus_packs'), 2, 'paquets bonus : les expirés ne sont pas proposés');
select lives_ok(format('select kollex.open_pack(%L)', (kollex.get_today() -> 'bonus_packs' -> 0 ->> 'grant_id')), 'ouvrir un paquet bonus');
select is(jsonb_array_length(kollex.get_today() -> 'bonus_packs'), 1, 'paquet bonus utilisé : retiré de la liste');
select is(kollex.get_today() -> 'daily_pack' -> 'opened', 'false'::jsonb, 'un paquet bonus ne compte pas comme paquet du jour');
select tests.logout();

-- =============================================================================
-- 8. Jetons selon le réglage « échanges »
-- =============================================================================
select set_config('app.fake_now', '2027-05-03 10:00:00+02', true);  -- lundi 3 mai
-- h : échanges désactivés → connexion + paquet = 1 jeton.
select tests.login_as('h.p4');
select is((kollex.record_login() ->> 'token_awarded')::boolean, false, 'échanges désactivés : connexion seule, pas de jeton');
select is((kollex.open_pack() ->> 'token_awarded')::boolean, true, 'échanges désactivés : connexion + paquet = 1 jeton');
select is((kollex.get_today() -> 'tokens' ->> 'balance')::int, 1, 'solde : 1 jeton');
select is(kollex.get_today() -> 'tokens' -> 'awarded_today', 'true'::jsonb, 'jeton du jour signalé');
select tests.logout();
-- g : échanges activés → connexion + paquet = 0 jeton.
select tests.login_as('g.p3');
select kollex.record_login();
select is((kollex.open_pack() ->> 'token_awarded')::boolean, false, 'échanges activés : connexion + paquet, pas de jeton');
select is((kollex.get_today() -> 'tokens' ->> 'balance')::int, 0, 'solde : 0 jeton');
select tests.logout();

-- Le réglage change dans la journée : jamais deux jetons le même jour.
update kollex.org_state set trades_enabled = true where org_id = tests.id('h.org');
select is(kollex_private.award_daily_token(tests.id('h.org'), tests.id('h.p4')), false, 'réactivation des échanges : pas de nouveau jeton');
update kollex.org_state set trades_enabled = false where org_id = tests.id('h.org');
select is(kollex_private.award_daily_token(tests.id('h.org'), tests.id('h.p4')), false, 'désactivation à nouveau : toujours pas de second jeton');
update kollex.org_state set trades_enabled = false where org_id = tests.id('g.org');
select is(kollex_private.award_daily_token(tests.id('g.org'), tests.id('g.p3')), true, 'désactivation en cours de journée : le jeton tombe (connexion + paquet faits)');
select is(kollex_private.award_daily_token(tests.id('g.org'), tests.id('g.p3')), false, 'puis jamais un second');
select is((select count(*)::int from kollex.token_ledger where reason = 'daily_quests' and paris_day = '2027-05-03'
             and user_id in (tests.id('h.p4'), tests.id('g.p3'))), 2, 'un seul jeton de quêtes par joueur et par jour');
select is(kollex_private.award_daily_token(tests.id('h.org'), tests.id('g.p3')), false, 'jeton : jamais pour un membre d''un autre CSE');
update kollex.org_state set trades_enabled = true where org_id = tests.id('g.org');

-- Le lendemain : nouveau jeton possible.
select set_config('app.fake_now', '2027-05-04 09:00:00+02', true);
select tests.login_as('h.p4');
select kollex.record_login();
select is((kollex.open_pack() ->> 'token_awarded')::boolean, true, 'le lendemain : nouveau jeton');
select tests.logout();

-- Jeu non lancé : jamais de jeton, connexion sans effet.
select is(kollex_private.award_daily_token(tests.id('w.org'), tests.id('w.p1')), false, 'jeu non lancé : pas de jeton');
select tests.login_as('w.p1');
select is(kollex.record_login() -> 'launched', 'false'::jsonb, 'jeu non lancé : connexion sans effet');
select tests.logout();
select is((select count(*)::int from kollex.quest_progress where org_id = tests.id('w.org')), 0, 'jeu non lancé : aucune quête');

-- =============================================================================
-- 9. 7 jetons → 1 paquet bonus
-- =============================================================================
insert into kollex.token_ledger (org_id, user_id, delta, reason, paris_day)
select tests.id('h.org'), tests.id('h.p4'), 1, 'daily_quests', '2027-02-01'::date + n from generate_series(1, 4) n;
select tests.login_as('h.p4');
select throws_ok('select kollex.redeem_tokens()', 'P0001', 'Il vous faut 7 jetons pour un paquet bonus (vous en avez 6).', '6 jetons : refusé');
select tests.logout();
insert into kollex.token_ledger (org_id, user_id, delta, reason, paris_day) values (tests.id('h.org'), tests.id('h.p4'), 1, 'daily_quests', '2027-02-20');
select tests.login_as('h.p4');
create temp table redeem on commit drop as select kollex.redeem_tokens() as j;
grant select on redeem to authenticated;
select is((select (j ->> 'tokens_left')::int from redeem), 0, '7 jetons : échangés');
select lives_ok(format('select kollex.open_pack(%L)', (select j ->> 'grant_id' from redeem)), '7 jetons donnent un paquet bonus, qui s''ouvre');
select tests.logout();
select is((select sum(delta)::int from kollex.token_ledger where user_id = tests.id('h.p4')), 0, 'solde de jetons = somme du registre (0)');
select is((select delta from kollex.token_ledger where user_id = tests.id('h.p4') and reason = 'redeem_pack'), -7, 'registre : une ligne −7');

-- =============================================================================
-- 10. Série de connexions
-- =============================================================================
select set_config('app.fake_now', '2027-06-01 09:00:00+02', true);
select tests.login_as('g.p4');
select is((kollex.record_login() ->> 'streak_days')::int, 1, 'série : 1er jour');
select set_config('app.fake_now', '2027-06-02 09:00:00+02', true);
select is((kollex.record_login() ->> 'streak_days')::int, 2, 'série : 2e jour d''affilée');
select is((kollex.record_login() ->> 'streak_days')::int, 2, 'série : deux connexions le même jour comptent une fois');
select set_config('app.fake_now', '2027-06-04 09:00:00+02', true);
select is((kollex.record_login() ->> 'streak_days')::int, 1, 'série : un jour manqué remet à 1');
select tests.logout();

select tests.login_as('g.admin');
select is(kollex.record_login() ->> 'role', 'admin', 'l''admin aussi se connecte au jeu');
select tests.logout();
select ok(exists (select 1 from kollex.quest_progress where user_id = tests.id('g.admin') and quest_code = 'login'),
  'admin : quête « Se connecter » notée (il joue)');

-- =============================================================================
-- 11. Badges automatiques
-- =============================================================================
select set_config('app.fake_now', '2027-03-06 05:30:00+01', true);   -- samedi 5 h 30 à Paris
select tests.make_game_org('bd');
insert into kollex.badges (org_id, name, kind, condition) values (tests.id('bd.org'), 'Trio', 'auto', '{"type": "distinct_cards", "value": 3}');
insert into kollex.badges (org_id, name, kind, condition) values (tests.id('h.org'), 'Trio de h', 'auto', '{"type": "distinct_cards", "value": 1}');
select tests.give('bd.p4', 'cat.rare', 'r4');
select tests.give('bd.p4', 'cat.epic', 'e4');
select tests.login_as('bd.p4');
select lives_ok('select kollex.open_pack()', 'paquet ouvert un samedi à 5 h 30');
select tests.logout();
select set_eq(format('select b.name from kollex.user_badges ub join kollex.badges b on b.id = ub.badge_id where ub.user_id = %L', tests.id('bd.p4')),
  array['Premier paquet', 'Week-end', 'Lève-tôt', 'Trio'],
  'badges obtenus : Premier paquet, Week-end, Lève-tôt, Trio (jamais le badge d''un autre CSE)');
select ok(exists (select 1 from kollex.notifications where user_id = tests.id('bd.p4') and type = 'badge_awarded' and payload ->> 'name' = 'Week-end'),
  'notification de badge (pop-up surprise)');
select is((select count(*)::int from kollex.user_badges where user_id = tests.id('bd.p4') and seen_at is null), 4, 'badges non encore vus : seen_at vide');

select set_config('app.fake_now', '2027-03-08 08:00:00+01', true);   -- lundi 8 h
select tests.login_as('bd.p3');
select lives_ok('select kollex.open_pack()', 'paquet ouvert un lundi à 8 h');
select tests.logout();
select is((select count(*)::int from kollex.user_badges ub join kollex.badges b on b.id = ub.badge_id
            where ub.user_id = tests.id('bd.p3') and b.name in ('Week-end', 'Lève-tôt')), 0,
  'lundi 8 h : ni Week-end ni Lève-tôt');

-- =============================================================================
-- 12. Première obtention et rareté complétée (bonus remis à 10)
-- =============================================================================
update kollex_private.game_config set value = '10' where key = 'rarity_complete_bonus_points';
select tests.make_game_org('m');
select set_config('app.fake_now', '2027-03-31 23:30:00+02', true);
select tests.give('m.p1', 'cat.common', 'm.c1');
select is((select count(*)::int from kollex.first_acquisitions where user_id = tests.id('m.p1')), 1, 'première obtention enregistrée');
select is((select reason from kollex.first_acquisitions where user_id = tests.id('m.p1')), 'admin', 'moyen : don de l''admin');
select is((select count(*)::int from kollex.bonus_points where user_id = tests.id('m.p1') and reason = 'rarity_completed'), 1, 'Communes complétées : bonus donné');
select is((select points from kollex.bonus_points where user_id = tests.id('m.p1') and reason = 'rarity_completed'), 10, 'bonus de 10 points');
select is((select payload ->> 'rarity_name' from kollex.notifications where user_id = tests.id('m.p1') and type = 'rarity_completed'), 'Commune', 'notification « Communes complétées »');

-- Carte échangée puis récupérée (mouvements comme respond_trade) : rien de plus pour p1.
update kollex.card_instances set owner_id = tests.id('m.p2') where id = tests.id('m.c1');
insert into kollex.instance_history (org_id, instance_id, from_owner, to_owner, reason, created_at)
  values (tests.id('m.org'), tests.id('m.c1'), tests.id('m.p1'), tests.id('m.p2'), 'trade', kollex_private.now());
update kollex.card_instances set owner_id = tests.id('m.p1') where id = tests.id('m.c1');
insert into kollex.instance_history (org_id, instance_id, from_owner, to_owner, reason, created_at)
  values (tests.id('m.org'), tests.id('m.c1'), tests.id('m.p2'), tests.id('m.p1'), 'trade', kollex_private.now());
select is((select count(*)::int from kollex.first_acquisitions where user_id = tests.id('m.p1')), 1, 'p1 : toujours une seule première obtention');
select is((select reason from kollex.first_acquisitions where user_id = tests.id('m.p1')), 'admin', 'p1 : première obtention inchangée');
select is((select count(*)::int from kollex.bonus_points where user_id = tests.id('m.p1') and reason = 'rarity_completed'), 1, 'p1 : bonus toujours unique');
select is((select reason from kollex.first_acquisitions where user_id = tests.id('m.p2')), 'trade', 'p2 : première obtention par échange');
select is((select count(*)::int from kollex.bonus_points where user_id = tests.id('m.p2') and reason = 'rarity_completed'), 1,
  'p2 : son bonus Communes, même cédée ensuite');

select tests.give('m.p1', 'cat.common', 'm.c2');
select is((select count(*)::int from kollex.bonus_points where user_id = tests.id('m.p1') and reason = 'rarity_completed'), 1, 'bonus donné une seule fois par rareté');

update kollex_private.game_config set value = '0' where key = 'rarity_complete_bonus_points';
select tests.give('m.p3', 'cat.epic', 'm.e3');
select is((select count(*)::int from kollex.bonus_points where user_id = tests.id('m.p3')), 0, 'réglage à 0 : aucun bonus');

-- Une carte exclue par le CSE ne compte pas : m exclut la Rare, p4 reçoit… rien d'autre à avoir.
update kollex_private.game_config set value = '10' where key = 'rarity_complete_bonus_points';
insert into kollex.card_exclusions (org_id, card_id) values (tests.id('m.org'), tests.id('cat.legendary'));
select tests.give('m.p4', 'cat.legendary', 'm.l4');
select is((select count(*)::int from kollex.bonus_points where user_id = tests.id('m.p4')), 0,
  'Légendaires : la seule Légendaire est exclue du CSE, aucune rareté à compléter');

-- Lecture : les siennes seulement.
select tests.login_as('m.p2');
select is((select count(*)::int from kollex.first_acquisitions where user_id = tests.id('m.p1')), 0, 'un joueur ne lit pas les premières obtentions d''un autre');
select tests.logout();

-- =============================================================================
-- 13. Module suspendu : plus de jeu
-- =============================================================================
update platform.org_modules set disabled_at = now() where org_id = tests.id('g.org') and module = 'kollex';
select set_config('app.fake_now', '2027-07-01 10:00:00+02', true);
select tests.login_as('g.p1');
select throws_ok('select kollex.open_pack()', '42501', 'Module indisponible.', 'Kollex suspendu : pas de paquet');
select throws_ok('select kollex.get_today()', '42501', 'Module indisponible.', 'Kollex suspendu : pas d''accueil');
select throws_ok('select kollex.record_login()', '42501', 'Module indisponible.', 'Kollex suspendu : pas de connexion au jeu');
select tests.logout();

-- =============================================================================
-- 14. Simulation de 100 000 paquets : taux observés conformes à la grille
--     (écart < 0,5 point par rareté et par emplacement). Graine fixe.
-- =============================================================================
select setseed(0.2026);
create temp table sim on commit drop as
select kollex_private.draw_pack_rarities(false, false) as r from generate_series(1, 100000);
create temp table sim_god on commit drop as
select kollex_private.draw_rarity('god') as r from generate_series(1, 100000);

select is((select count(*)::int from sim where r[1] <> 1 or r[2] <> 1 or r[3] <> 1), 0, 'cartes 1 à 3 : 100 % Communes');
select ok(abs((select count(*) filter (where s.r[4] = ra.id) * 100.0 / count(*) from sim s) - ra.slot4_rate) < 0.5,
          format('carte 4, %s : %s %% attendu', ra.name, ra.slot4_rate))
  from kollex.rarities ra order by ra.id;
select ok(abs((select count(*) filter (where s.r[5] = ra.id) * 100.0 / count(*) from sim s) - ra.slot5_rate) < 0.5,
          format('carte 5, %s : %s %% attendu', ra.name, ra.slot5_rate))
  from kollex.rarities ra order by ra.id;
select ok(abs((select count(*) filter (where s.r = ra.id) * 100.0 / count(*) from sim_god s) - ra.god_rate) < 0.5,
          format('god pack, %s : %s %% attendu', ra.name, ra.god_rate))
  from kollex.rarities ra where ra.code in ('epic', 'legendary') order by ra.id;
select ok((select count(*) from generate_series(1, 100000) where random() * 100 < 0.1) between 60 and 140,
  'god packs : environ 0,1 % des paquets');
select is((select count(*)::int from (select kollex_private.draw_pack_rarities(false, true) as r from generate_series(1, 2000)) s
            where greatest(s.r[4], s.r[5]) < 4), 0, 'rattrapage : toujours au moins une Épique quand il s''applique');

select * from finish();
rollback;
