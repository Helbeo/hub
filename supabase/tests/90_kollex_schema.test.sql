-- =============================================================================
-- KOLLEX K1 — Schéma kollex : droits (liste fermée), RLS partout, clés composites,
-- déclencheurs repris de Kollex, isolation entre CSE (membre, admin, super-admin),
-- contenus cachés (rattrapage, réglages, badges secrets, paquets et jetons des
-- autres), module suspendu ou non activé, départ d'un membre, suppression d'un client.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- Jeu d'essai : celui du socle (fixtures/platform.psql) ; Kollex actif sur a et b.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- Jeu d'essai Kollex (en postgres, sans RLS)
-- -----------------------------------------------------------------------------
insert into platform.org_modules (org_id, module) values (tests.id('a.org'), 'kollex');
update platform.org_modules set disabled_at = null where org_id = tests.id('b.org') and module = 'kollex';
-- Bonus « rareté complétée » coupé : sinon l'arrivée des cartes d'essai crée des notifications (testé en 91).
update kollex_private.game_config set value = '0' where key = 'rarity_complete_bonus_points';

-- Catalogue commun : une carte publiée, une retirée.
insert into kollex.cards (id, org_id, number, name, category, abilities, rarity_id, status) values
  (tests.new_id('cat.1'), null, '001', 'Carte du catalogue', 'Bureau', '["a", "b"]', 1, 'published'),
  (tests.new_id('cat.2'), null, '002', 'Carte retirée',      'Bureau', '["a", "b"]', 2, 'retired');

-- Secret de la plateforme : badge « Week-end » (fixe, migration 36).
insert into tests.ids (key, id) values ('badge.secret', '5a8ff1bc-5acc-49db-b9da-2abfdb739c4a');

create function tests.make_kollex(p text) returns void
language plpgsql as $$
declare
  o   uuid := tests.id(p || '.org');
  m1  uuid := tests.id(p || '.m1');
  m2  uuid := tests.id(p || '.m2');
  adm uuid := tests.id(p || '.admin');
begin
  insert into kollex.org_state (org_id, launched_at) values (o, now());
  insert into kollex.players (org_id, user_id, streak_days) values (o, m1, 3), (o, m2, 1);
  delete from kollex.sets where org_id = o and is_base; -- créée à l'activation (K6, migration 44)
  insert into kollex.sets (id, org_id, name, is_base) values (tests.new_id(p || '.set'), o, 'Base ' || p, true);
  insert into kollex.cards (id, org_id, number, name, category, abilities, rarity_id, status, created_by) values
    (tests.new_id(p || '.card'),  o, 'CSE-001', 'Carte du CSE ' || p, 'Atelier', '["a", "b"]', 3, 'validated', adm),
    (tests.new_id(p || '.draft'), o, 'CSE-002', 'Brouillon ' || p,    'Atelier', '["a", "b"]', 1, 'draft',     adm);
  insert into kollex.card_exclusions (org_id, card_id, excluded_by) values (o, tests.id('cat.2'), adm);
  insert into kollex.generations (org_id, card_id, prompt, cost_credits, created_by) values (o, tests.id(p || '.card'), 'Une galette', 1, adm);
  insert into kollex.credit_ledger (org_id, delta, reason) values (o, 10, 'achat');

  insert into kollex.card_instances (id, org_id, card_id, owner_id, origin) values
    (tests.new_id(p || '.i1'), o, tests.id('cat.1'),    m1, 'pack'),
    (tests.new_id(p || '.i2'), o, tests.id(p || '.card'), m2, 'pack');
  insert into kollex.pack_grants (id, org_id, user_id, granted_by, reason) values (tests.new_id(p || '.grant'), o, m2, adm, 'admin');
  insert into kollex.pack_openings (id, org_id, user_id, set_id, kind, paris_day) values
    (tests.new_id(p || '.pack'), o, m1, tests.id(p || '.set'), 'daily', current_date);
  insert into kollex.gold_tickets (id, org_id, name, stock, ends_at, created_by) values
    (tests.new_id(p || '.ticket'), o, 'Lot ' || p, 2, now() + interval '7 days', adm);
  insert into kollex.pack_cards (org_id, pack_id, position, card_id, instance_id, gold_ticket_id) values
    (o, tests.id(p || '.pack'), 1, null, null, tests.id(p || '.ticket')),
    (o, tests.id(p || '.pack'), 2, tests.id('cat.1'), tests.id(p || '.i1'), null);
  insert into kollex.gold_ticket_wins (org_id, ticket_id, user_id, pack_id) values (o, tests.id(p || '.ticket'), m1, tests.id(p || '.pack'));
  insert into kollex_private.pity_counters (org_id, user_id, set_id, packs_without_epic) values (o, m1, tests.id(p || '.set'), 3);
  insert into kollex.miracle_offers (org_id, user_id, paris_day, pack_ids) values (o, m2, current_date, array[tests.id(p || '.pack')]);
  insert into kollex.miracle_picks (org_id, user_id, paris_day, pack_id, card_id) values (o, m2, current_date, tests.id(p || '.pack'), tests.id('cat.1'));
  insert into kollex.trades (id, org_id, from_user, to_user, offered_instance, requested_instance, rarity_id, paris_day, expires_at) values
    (tests.new_id(p || '.trade'), o, m1, m2, tests.id(p || '.i1'), tests.id(p || '.i2'), 1, current_date, now() + interval '48 hours');
  insert into kollex.instance_history (org_id, instance_id, from_owner, to_owner, reason) values
    (o, tests.id(p || '.i1'), null, m1, 'pack'),
    (o, tests.id(p || '.i2'), null, m2, 'pack');
  insert into kollex.quest_progress (org_id, user_id, quest_code, paris_day) values (o, m1, 'login', current_date);
  insert into kollex.token_ledger (org_id, user_id, delta, reason, paris_day) values (o, m1, 1, 'daily_quests', current_date);
  insert into kollex.bonus_points (org_id, user_id, points, reason) values (o, m1, 1, 'miracle_picked');
  insert into kollex.first_acquisitions (org_id, user_id, card_id, first_at, reason) values (o, m1, tests.id('cat.1'), now(), 'pack') on conflict do nothing;
  insert into kollex.badges (id, org_id, name, kind) values (tests.new_id(p || '.badge'), o, 'Badge du CSE ' || p, 'manual');
  insert into kollex.user_badges (org_id, user_id, badge_id) values
    (o, m1, tests.id(p || '.badge')), (o, m1, tests.id('badge.secret'));
  insert into kollex.notifications (org_id, user_id, type) values (o, m1, 'trade_offer');
  insert into kollex.feedback (org_id, author_id, kind, message) values (o, m1, 'idea', 'Une idée de ' || p);
end $$;

select tests.make_kollex('a');
select tests.make_kollex('b');

-- Tables de kollex et kollex_private où un rôle a un droit.
create function tests.kollex_tables(p_role text, p_write boolean) returns text[]
language sql stable as $$
  select coalesce(array_agg(ns.nspname || '.' || c.relname order by ns.nspname, c.relname), '{}')
    from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname in ('kollex', 'kollex_private') and c.relkind in ('r', 'p', 'v')
     and case when p_write
              then has_table_privilege(p_role, c.oid, 'INSERT') or has_table_privilege(p_role, c.oid, 'DELETE')
                   or has_any_column_privilege(p_role, c.oid, 'UPDATE') or has_any_column_privilege(p_role, c.oid, 'INSERT')
              else has_any_column_privilege(p_role, c.oid, 'SELECT') end
$$;

create function tests.kollex_functions(p_role text) returns text[]
language sql stable as $$
  select coalesce(array_agg(n.nspname || '.' || p.proname order by n.nspname, p.proname), '{}')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('kollex', 'kollex_private') and has_function_privilege(p_role, p.oid, 'EXECUTE')
$$;

-- Tables de kollex (avec org_id) où l'appelant voit au moins une ligne du CSE donné.
create function tests.kollex_tables_with_rows_of(p_org uuid) returns text[]
language plpgsql as $$
declare r record; n bigint; res text[] := '{}';
begin
  for r in select c.relname from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
            join pg_attribute a on a.attrelid = c.oid and a.attname = 'org_id'
           where ns.nspname = 'kollex' and c.relkind = 'r' order by c.relname loop
    execute format('select count(*) from kollex.%I where org_id = $1', r.relname) into n using p_org;
    if n > 0 then res := res || r.relname::text; end if;
  end loop;
  return res;
end $$;

-- Nombre de lignes du CSE donné dans toutes les tables de kollex et kollex_private (postgres).
create function tests.kollex_rows_of(p_org uuid) returns bigint
language plpgsql as $$
declare r record; n bigint; total bigint := 0;
begin
  for r in select ns.nspname, c.relname from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
            join pg_attribute a on a.attrelid = c.oid and a.attname = 'org_id'
           where ns.nspname in ('kollex', 'kollex_private') and c.relkind = 'r' loop
    execute format('select count(*) from %I.%I where org_id = $1', r.nspname, r.relname) into n using p_org;
    total := total + n;
  end loop;
  return total;
end $$;

grant execute on all functions in schema tests to anon, authenticated;

-- Toutes les tables de kollex rattachées à un CSE (pour les listes attendues).
create temp table all_org_tables as
  select array_agg(c.relname::text order by c.relname) as t
    from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'org_id'
   where ns.nspname = 'kollex' and c.relkind = 'r';
grant select on all_org_tables to authenticated;

-- =============================================================================
-- 1. Schémas, tables, droits (liste fermée)
-- =============================================================================
select has_schema('kollex', 'le schéma kollex existe');
select has_schema('kollex_private', 'le schéma kollex_private existe');
select tables_are('kollex', array[
  'badges', 'bonus_points', 'card_exclusions', 'card_instances', 'cards', 'credit_ledger', 'feedback',
  'first_acquisitions', 'generations', 'gold_ticket_wins', 'gold_tickets', 'instance_history',
  'miracle_offers', 'miracle_picks', 'notifications', 'org_state', 'pack_cards', 'pack_grants',
  'pack_openings', 'players', 'quest_progress', 'quests', 'rarities', 'sets', 'token_ledger',
  'trades', 'user_badges']::name[], 'kollex : 27 tables, et aucune autre');
select tables_are('kollex_private', array['game_config', 'pity_counters']::name[],
  'kollex_private : réglages et rattrapage caché, et aucune autre table');
select views_are('kollex_private', array['drawable_cards']::name[], 'kollex_private : vue de tirage');
select views_are('kollex', array[]::name[], 'kollex : aucune vue');
select is((select name from platform.modules where code = 'kollex'), 'Kollex', 'catalogue du socle : kollex');

select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('kollex', 'kollex_private') and c.relkind in ('r', 'p') and not c.relrowsecurity),
  '{}'::text[], 'RLS activée sur toutes les tables de kollex et kollex_private');

select schema_privs_are('kollex', 'anon', array[]::text[], 'anon : aucun accès au schéma kollex');
select schema_privs_are('kollex', 'authenticated', array['USAGE'], 'authenticated : USAGE seul sur kollex');
select schema_privs_are('kollex_private', 'anon', array[]::text[], 'anon : aucun accès à kollex_private');
select schema_privs_are('kollex_private', 'authenticated', array['USAGE'], 'authenticated : USAGE seul sur kollex_private (aides RLS)');
select schema_privs_are('kollex_private', 'service_role', array[]::text[], 'service_role : aucun accès à kollex_private');

select is(tests.kollex_tables('anon', false), '{}'::text[], 'anon : aucune table lisible');
select is(tests.kollex_tables('authenticated', false),
  (select array_agg('kollex.' || t order by t) from unnest(array[
    'badges', 'bonus_points', 'card_exclusions', 'card_instances', 'cards', 'credit_ledger', 'feedback',
    'first_acquisitions', 'generations', 'gold_ticket_wins', 'gold_tickets', 'instance_history',
    'miracle_offers', 'miracle_picks', 'notifications', 'org_state', 'pack_cards', 'pack_grants',
    'pack_openings', 'players', 'quest_progress', 'quests', 'rarities', 'sets', 'token_ledger',
    'trades', 'user_badges']) t),
  'authenticated : lit les tables de kollex (sous RLS) ; ni réglages, ni rattrapage, ni vue de tirage');
select is(tests.kollex_tables('service_role', false), '{}'::text[], 'service_role : aucune table lisible');
select is(tests.kollex_tables('anon', true), '{}'::text[], 'anon : aucune écriture');
select is(tests.kollex_tables('authenticated', true), '{}'::text[], 'authenticated : aucune écriture directe');
select is(tests.kollex_tables('service_role', true), '{}'::text[], 'service_role : aucune écriture directe');

select is(tests.kollex_functions('anon'), '{}'::text[], 'anon : aucune fonction de kollex');
select is((select array_agg(f order by f) from unnest(tests.kollex_functions('authenticated')) f where f like 'kollex\_private.%'),
  array['kollex_private.can_play', 'kollex_private.has_badge', 'kollex_private.in_my_org', 'kollex_private.is_admin_of',
        'kollex_private.is_mine', 'kollex_private.is_my_pack', 'kollex_private.ticket_image_visible', 'kollex_private.won_ticket'],
  'authenticated : dans kollex_private, les 8 aides RLS seulement (ni déclencheurs, ni fonctions internes) ; fonctions de kollex : listes des tests 91 et suivants');
select is(tests.kollex_functions('service_role'), '{}'::text[], 'service_role : aucune fonction de kollex');

select is(
  (select coalesce(array_agg(n.nspname || '.' || p.proname order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('kollex', 'kollex_private')
      and not (p.prosecdef and p.proconfig = array['search_path=""'])),
  '{}'::text[], 'toutes les fonctions de kollex : security definer, search_path vide');

-- Le socle n'a pas bougé.
select is(tests.executable_functions('service_role'),
  array['platform.can_access_platform', 'platform.can_join', 'platform.count_join_attempts', 'platform.invite_admin', 'platform.record_join_attempt', 'platform.set_org_module'],
  'socle : fonctions du rôle serveur inchangées');

-- Données de référence.
select is((select array_agg(code || ':' || points order by id) from kollex.rarities),
  array['common:1', 'uncommon:2', 'rare:4', 'epic:8', 'legendary:15'], '5 raretés, barème 1/2/4/8/15');
select is((select array[sum(slot4_rate), sum(slot5_rate), sum(god_rate)] from kollex.rarities),
  array[100, 100, 100]::numeric[], 'taux : chaque colonne totalise 100 %');
select is((select tradable from kollex.rarities where code = 'legendary'), false, 'Légendaires non échangeables');
select is((select weekly_trade_limit from kollex.rarities where code = 'epic'), 1, '1 Épique échangée par semaine');
select is((select array_agg(code order by code) from kollex.quests), array['login', 'open_pack', 'trade'], '3 quêtes');
select is((select count(*)::int from kollex.badges where org_id is null), 4, '4 badges de la plateforme');
select is((select count(*)::int from kollex.badges where org_id is null and is_secret), 2, 'dont 2 secrets');
select is((select count(*)::int from kollex_private.game_config), 11, '11 réglages');
select is((select value from kollex_private.game_config where key = 'gold_ticket_rate'), '0.1'::jsonb, 'ticket d''or : 0,1 %');
select is((select count(*)::int from kollex_private.game_config where key = 'active_player_days'), 0, 'réglage inutilisé non repris');

select is((select public from storage.buckets where id = 'kollex-catalogue'), true, 'bucket kollex-catalogue public');
select is((select public from storage.buckets where id = 'kollex-tickets-or'), false, 'bucket kollex-tickets-or privé');

-- =============================================================================
-- 2. Clés composites et déclencheurs (en postgres : même sans RLS, la base refuse)
-- =============================================================================
select throws_ok(format($$insert into kollex.card_instances (org_id, card_id, owner_id, origin) values (%L, %L, %L, 'admin')$$,
  tests.id('a.org'), tests.id('cat.1'), tests.id('b.m1')), '23503', null, 'exemplaire : propriétaire d''un autre CSE refusé');
select throws_ok(format($$insert into kollex.trades (org_id, from_user, to_user, offered_instance, requested_instance, rarity_id, paris_day, expires_at)
  values (%L, %L, %L, %L, %L, 1, current_date + 1, now() + interval '1 day')$$,
  tests.id('a.org'), tests.id('a.m1'), tests.id('a.m2'), tests.id('a.i1'), tests.id('b.i2')), '23503', null,
  'échange : exemplaire d''un autre CSE refusé');
select throws_ok(format($$insert into kollex.pack_cards (org_id, pack_id, position, gold_ticket_id) values (%L, %L, 3, %L)$$,
  tests.id('a.org'), tests.id('a.pack'), tests.id('b.ticket')), '23503', null, 'paquet : ticket d''or d''un autre CSE refusé');
select throws_ok(format($$insert into kollex.pack_openings (org_id, user_id, set_id, kind, paris_day) values (%L, %L, %L, 'daily', current_date + 1)$$,
  tests.id('a.org'), tests.id('a.m1'), tests.id('b.set')), '23503', null, 'paquet : extension d''un autre CSE refusée');
select throws_ok(format($$insert into kollex.instance_history (org_id, instance_id, to_owner, reason) values (%L, %L, %L, 'admin')$$,
  tests.id('a.org'), tests.id('b.i1'), tests.id('a.m1')), '23503', null, 'historique : exemplaire d''un autre CSE refusé');

select throws_ok(format($$insert into kollex.card_instances (org_id, card_id, owner_id, origin) values (%L, %L, %L, 'admin')$$,
  tests.id('a.org'), tests.id('b.card'), tests.id('a.m1')), '23514', 'Cette carte appartient à un autre CSE.',
  'exemplaire : carte d''un autre CSE refusée');
select throws_ok(format($$insert into kollex.user_badges (org_id, user_id, badge_id) values (%L, %L, %L)$$,
  tests.id('a.org'), tests.id('a.m2'), tests.id('b.badge')), '23514', 'Ce badge appartient à un autre CSE.',
  'badge d''un autre CSE refusé');
select throws_ok(format($$insert into kollex.card_exclusions (org_id, card_id) values (%L, %L)$$,
  tests.id('a.org'), tests.id('a.card')), '23514', 'Seules les cartes du catalogue peuvent être exclues.',
  'exclusion : cartes du catalogue seulement');
select throws_ok(format($$update kollex.cards set name = 'Autre' where id = %L$$, tests.id('a.card')),
  '23514', 'Carte validée : son contenu ne peut plus être modifié.', 'carte validée figée');
select throws_ok(format($$update kollex.cards set status = 'draft' where id = %L$$, tests.id('a.card')),
  '23514', null, 'carte : pas de retour en brouillon');
select lives_ok(format($$update kollex.cards set status = 'retired' where id = %L$$, tests.id('a.card')), 'carte validée → retirée');
select throws_ok(format($$update kollex.cards set org_id = null, number = 'X1' where id = %L$$, tests.id('a.draft')),
  '23514', null, 'carte : ne change pas de propriétaire');
select throws_ok(format($$update kollex.cards set status = 'published' where id = %L$$, tests.id('a.draft')),
  '23514', null, 'carte d''un CSE jamais publiée');
select throws_ok($$insert into kollex.cards (number, name, category, abilities, rarity_id, status) values ('CSE-9', 'x', 'y', '["a","b"]', 1, 'published')$$,
  '23514', null, 'catalogue : pas de numéro « CSE- »');
select throws_ok(format($$update kollex.org_state set launched_at = now() - interval '1 day' where org_id = %L$$, tests.id('a.org')),
  '23514', 'Le lancement du jeu est définitif : sa date ne peut plus être modifiée.', 'lancement définitif');
set constraints all immediate;
select throws_ok($$update kollex.rarities set slot4_rate = slot4_rate + 1 where id = 2$$,
  '23514', null, 'taux des raretés : total 100 % exigé');
set constraints all deferred;
select throws_ok(format($$insert into kollex.pack_openings (org_id, user_id, set_id, kind, paris_day) values (%L, %L, %L, 'daily', current_date)$$,
  tests.id('a.org'), tests.id('a.m1'), tests.id('a.set')), '23505', null, 'un seul paquet du jour par joueur');

-- Catalogue : un membre (même admin) ne peut pas le modifier, même par une fonction serveur.
select tests.login_as('a.admin');
select set_config('role', 'postgres', true);
select throws_ok(format($$update kollex.cards set name = 'Piratée' where id = %L$$, tests.id('cat.1')),
  '42501', 'Seul un super-admin peut modifier le catalogue.', 'catalogue : modification refusée à un admin de CSE');
select tests.logout();

-- =============================================================================
-- 3. Isolation et visibilité
-- =============================================================================
-- Membre a.m1.
select tests.login_as('a.m1');
select is(tests.kollex_tables_with_rows_of(tests.id('b.org')), '{}'::text[], 'a.m1 : aucune ligne du CSE B');
select is(tests.kollex_tables_with_rows_of(tests.id('a.org')),
  array['badges', 'bonus_points', 'card_exclusions', 'card_instances', 'cards', 'feedback', 'first_acquisitions',
        'gold_ticket_wins', 'gold_tickets', 'instance_history', 'notifications', 'org_state', 'pack_cards',
        'pack_openings', 'players', 'quest_progress', 'sets', 'token_ledger', 'trades', 'user_badges'],
  'a.m1 : ses propres données et celles communes au CSE ; ni créations IA, ni crédits, ni paquets bonus ni pioche des autres');
select is((select count(*)::int from kollex.rarities), 5, 'a.m1 : raretés lisibles');
select is((select count(*)::int from kollex.quests), 3, 'a.m1 : quêtes lisibles');
select is((select count(*)::int from kollex.card_instances), 2, 'a.m1 : collection de tout son CSE (la sienne et celle de a.m2)');
select is((select array_agg(number order by number) from kollex.cards), array['001', '002', 'CSE-001'],
  'a.m1 : catalogue (publié et retiré) et cartes validées de son CSE ; pas de brouillon');
select is((select count(*)::int from kollex.instance_history where to_owner = tests.id('a.m2')), 0,
  'a.m1 : historique d''un exemplaire d''un collègue non visible');
select is((select count(*)::int from kollex.badges where id = tests.id('badge.secret')), 1, 'a.m1 : voit le badge secret qu''il a');
select throws_ok($$select count(*) from kollex_private.game_config$$, '42501', null, 'réglages : illisibles en direct');
select throws_ok($$select count(*) from kollex_private.pity_counters$$, '42501', null, 'rattrapage : illisible en direct');
select throws_ok($$select count(*) from kollex_private.drawable_cards$$, '42501', null, 'vue de tirage : illisible en direct');
select throws_ok($$insert into kollex.quest_progress (org_id, user_id, quest_code, paris_day) values (platform_private.current_org_id(), auth.uid(), 'trade', current_date)$$,
  '42501', null, 'a.m1 : aucune écriture directe');
select throws_ok($$update kollex.notifications set read_at = now()$$, '42501', null, 'a.m1 : notifications non modifiables en direct');
select tests.logout();

-- Membre a.m2 : ne voit ni le paquet, ni les jetons, ni le lot de a.m1 ; pas le badge secret.
select tests.login_as('a.m2');
select is((select count(*)::int from kollex.pack_openings), 0, 'a.m2 : paquets des autres invisibles');
select is((select count(*)::int from kollex.pack_cards), 0, 'a.m2 : contenu des paquets des autres invisible');
select is((select count(*)::int from kollex.token_ledger), 0, 'a.m2 : jetons des autres invisibles');
select is((select count(*)::int from kollex.gold_tickets), 0, 'a.m2 : lots non gagnés invisibles');
select is((select count(*)::int from kollex.notifications), 0, 'a.m2 : notifications des autres invisibles');
select is((select count(*)::int from kollex.feedback), 0, 'a.m2 : retours des autres invisibles');
select is((select count(*)::int from kollex.trades), 1, 'a.m2 : voit l''échange qui le concerne');
select is((select count(*)::int from kollex.badges where id = tests.id('badge.secret')), 0, 'a.m2 : badge secret non obtenu invisible');
select is((select count(*)::int from kollex.user_badges), 2, 'a.m2 : badges obtenus par le CSE visibles (profil public)');
select tests.logout();

-- Admin a : tout son CSE, rien de B.
select tests.login_as('a.admin');
select is(tests.kollex_tables_with_rows_of(tests.id('b.org')), '{}'::text[], 'admin A : aucune ligne du CSE B');
select is(tests.kollex_tables_with_rows_of(tests.id('a.org')),
  (select array_agg(x order by x) from unnest((select t from all_org_tables)) x
    where x not in ('first_acquisitions', 'notifications')),
  'admin A : tout son CSE sauf les notifications et premières acquisitions des joueurs');
select is((select count(*)::int from kollex.cards where org_id = tests.id('a.org')), 2, 'admin A : voit ses brouillons');
select is((select count(*)::int from kollex.badges where id = tests.id('badge.secret')), 1, 'admin A : voit les badges secrets');
select tests.logout();

-- Super-admin : tous les CSE, sauf les notifications.
select tests.login_as('super');
select is(tests.kollex_tables_with_rows_of(tests.id('b.org')),
  (select array_agg(x order by x) from unnest((select t from all_org_tables)) x where x <> 'notifications'),
  'super-admin : tout le CSE B sauf les notifications');
select throws_ok($$insert into kollex.rarities (id, code, name, symbol, points) values (5, 'x', 'x', 'x', 1)$$,
  '42501', null, 'super-admin : aucune écriture directe');
select tests.logout();

-- Compte sans CSE, visiteur.
select tests.login_as('nobody');
select is((select count(*)::int from kollex.rarities), 0, 'compte sans CSE : rien, pas même les raretés');
select is((select count(*)::int from kollex.cards), 0, 'compte sans CSE : pas de catalogue');
select tests.logout();
select tests.login_anon();
select throws_ok($$select count(*) from kollex.cards$$, '42501', null, 'visiteur : cartes inaccessibles');
select tests.logout();

-- =============================================================================
-- 4. Départ d'un membre : ses données partent, les traces partagées restent
-- =============================================================================
select tests.login_as('a.admin');
select lives_ok($$select platform.remove_member(tests.id('a.m2'))$$, 'admin A retire a.m2 du CSE (remove_member du socle)');
select tests.logout();
select is((select count(*)::int from kollex.card_instances where owner_id = tests.id('a.m2')), 0, 'ses exemplaires sont supprimés');
select is((select count(*)::int from kollex.players where user_id = tests.id('a.m2')), 0, 'sa ligne de joueur est supprimée');
select is((select count(*)::int from kollex.pack_grants where user_id = tests.id('a.m2')), 0, 'ses paquets bonus sont supprimés');
select is((select count(*)::int from kollex.miracle_picks where user_id = tests.id('a.m2')), 0, 'sa pioche miracle est supprimée');
select is((select count(*)::int from kollex.trades where id = tests.id('a.trade') and to_user is null and requested_instance is null), 1,
  'l''échange reste, sans lui ni son exemplaire');
select is((select count(*)::int from kollex.card_instances where id = tests.id('a.i1')), 1, 'les cartes des autres restent');
select is((select count(*)::int from kollex.card_instances where org_id = tests.id('b.org')), 2, 'CSE B intact');

-- =============================================================================
-- 5. Module suspendu ou non activé : plus rien de visible
-- =============================================================================
update platform.org_modules set disabled_at = now() where org_id = tests.id('a.org') and module = 'kollex';
select tests.login_as('a.m1');
select is(tests.kollex_tables_with_rows_of(tests.id('a.org')), '{}'::text[], 'Kollex suspendu sur A : rien de visible, même ses cartes');
select is((select count(*)::int from kollex.rarities), 0, 'Kollex suspendu sur A : contenu commun invisible');
select is((select count(*)::int from kollex.cards), 0, 'Kollex suspendu sur A : catalogue invisible');
select tests.logout();
select tests.login_as('a.admin');
select is(tests.kollex_tables_with_rows_of(tests.id('a.org')), '{}'::text[], 'Kollex suspendu sur A : rien pour l''admin non plus');
select tests.logout();
select tests.login_as('b.m1');
select cmp_ok(cardinality(tests.kollex_tables_with_rows_of(tests.id('b.org'))), '>', 0, 'CSE B non concerné par la suspension de A');
select tests.logout();

delete from platform.org_modules where org_id = tests.id('b.org') and module = 'kollex';
select tests.login_as('b.m1');
select is(tests.kollex_tables_with_rows_of(tests.id('b.org')), '{}'::text[], 'Kollex non activé : rien de visible');
select tests.logout();

-- =============================================================================
-- 6. Suppression d'un client : toutes ses données Kollex partent
-- =============================================================================
select cmp_ok(tests.kollex_rows_of(tests.id('b.org')), '>', 0::bigint, 'B a des données Kollex');
select lives_ok(format($$delete from platform.organizations where id = %L$$, tests.id('b.org')), 'suppression du CSE B');
select is(tests.kollex_rows_of(tests.id('b.org')), 0::bigint, 'plus aucune ligne Kollex du CSE B');
select is((select count(*)::int from kollex.cards where org_id is null), 2, 'catalogue commun intact');
select cmp_ok(tests.kollex_rows_of(tests.id('a.org')), '>', 0::bigint, 'CSE A intact');

select * from finish();
rollback;
