-- =============================================================================
-- KOLLEX K2b — Pioche miracle (portage du test Kollex 40_miracle)
-- =============================================================================
begin;
set local app.fake_now = '2027-03-01 10:00:00+01';
\ir fixtures/platform.psql
\ir fixtures/kollex.psql
select tests.make_game_org('g');
select no_plan();

-- Paquets ouverts aujourd'hui par p1, p2, p3 (paquets « normaux »).
do $$
declare k text;
begin
  foreach k in array array['g.p1', 'g.p2', 'g.p3'] loop
    perform tests.login_as(k);
    perform kollex.open_pack();
    perform tests.logout();
  end loop;
end $$;
-- Compteur de rattrapage de p1 après son ouverture (il dépend du tirage) :
-- la pioche miracle ne doit pas le modifier.
create temp table pity_before on commit drop as
  select packs_without_epic from kollex_private.pity_counters where user_id = tests.id('g.p1');
-- On remplace ces paquets aléatoires par des contenus connus : 5 Communes.
update kollex.pack_cards pc set card_id = tests.id('cat.common'), gold_ticket_id = null
 where pc.org_id = tests.id('g.org');

-- Un paquet avec une Légendaire (p4) et un paquet avec un ticket d'or (linked n'a pas le droit… on utilise p2 un autre jour).
insert into tests.ids (key) values ('pk_legendary'), ('pk_gold'), ('gt');
insert into kollex.pack_openings (id, org_id, user_id, set_id, kind, paris_day, created_at) values
  (tests.id('pk_legendary'), tests.id('g.org'), tests.id('g.p4'), tests.id('g.set'), 'daily', '2027-02-28', kollex_private.now() - interval '1 hour'),
  (tests.id('pk_gold'),      tests.id('g.org'), tests.id('g.p2'), tests.id('g.set'), 'daily', '2027-02-28', kollex_private.now() - interval '2 hours');
insert into kollex.gold_tickets (id, org_id, name, stock, ends_at) values (tests.id('gt'), tests.id('g.org'), 'Lot', 1, '2027-04-01');
insert into kollex.pack_cards (org_id, pack_id, position, card_id, gold_ticket_id)
select tests.id('g.org'), tests.id('pk_legendary'), n, case when n = 5 then tests.id('cat.legendary') else tests.id('cat.common') end, null
  from generate_series(1, 5) n;
insert into kollex.pack_cards (org_id, pack_id, position, card_id, gold_ticket_id)
select tests.id('g.org'), tests.id('pk_gold'), n, case when n = 1 then null else tests.id('cat.common') end,
       case when n = 1 then tests.id('gt') end
  from generate_series(1, 5) n;
-- Un paquet trop ancien (plus de 24 h).
insert into tests.ids (key) values ('pk_old');
insert into kollex.pack_openings (id, org_id, user_id, set_id, kind, paris_day, created_at) values
  (tests.id('pk_old'), tests.id('g.org'), tests.id('g.p3'), tests.id('g.set'), 'daily', '2027-02-27', kollex_private.now() - interval '25 hours');
insert into kollex.pack_cards (org_id, pack_id, position, card_id)
select tests.id('g.org'), tests.id('pk_old'), n, tests.id('cat.common') from generate_series(1, 5) n;

-- Identifiants des paquets du jour (lus en tant que postgres : un joueur ne voit pas les paquets des autres).
insert into tests.ids (key, id)
select 'pk_' || split_part(k, '.', 2), po.id
  from unnest(array['g.p2', 'g.p3']) k
  join kollex.pack_openings po on po.user_id = tests.id(k) and po.paris_day = '2027-03-01';

-- -----------------------------------------------------------------------------
select tests.login_as('g.p1');
create temp table offer1 as select kollex.miracle_offer() as j;
select set_eq('select (p ->> ''pack_id'')::uuid from offer1, jsonb_array_elements(j -> ''packs'') p',
  format('values (%L::uuid), (%L::uuid)', tests.id('pk_p2'), tests.id('pk_p3')),
  'offre : les paquets du jour des autres joueurs, sans le sien');
select is((select count(*)::int from offer1, jsonb_array_elements(j -> 'packs') p
            where (p ->> 'pack_id')::uuid in (tests.id('pk_legendary'), tests.id('pk_gold'), tests.id('pk_old'))), 0,
  'offre : ni Légendaire, ni ticket d''or, ni paquet de plus de 24 h');
select is((select count(*)::int from offer1, jsonb_array_elements(j -> 'packs') p, jsonb_array_elements(p -> 'cards') c
            where (c ->> 'rarity_id')::int = 5), 0, 'aucune carte Légendaire dans l''offre');
select ok((select bool_and(p ? 'owner_name' and jsonb_array_length(p -> 'cards') = 5) from offer1, jsonb_array_elements(j -> 'packs') p),
  'chaque paquet proposé montre ses 5 cartes et le nom de son propriétaire');
select tests.logout();

-- La liste est figée pour la journée, même si d'autres paquets sont ouverts ensuite.
select tests.login_as('g.p4');
select lives_ok('select kollex.open_pack()', 'p4 ouvre son paquet après la première offre');
select tests.logout();
select tests.login_as('g.p1');
select is((select jsonb_agg(p -> 'pack_id' order by p ->> 'pack_id') from jsonb_array_elements(kollex.miracle_offer() -> 'packs') p),
          (select jsonb_agg(p -> 'pack_id' order by p ->> 'pack_id') from offer1, jsonb_array_elements(j -> 'packs') p),
  'appel suivant : même liste');

select throws_ok(format('select kollex.miracle_pick(%L)', tests.id('pk_old')),
  'P0001', 'Ce paquet ne fait pas partie de votre pioche du jour.', 'pioche hors de l''offre : refusée');
select lives_ok(format('select kollex.miracle_pick(%L)', tests.id('pk_p2')),
  'pioche dans un paquet de l''offre');
select throws_ok(format('select kollex.miracle_pick(%L)', tests.id('pk_p3')),
  'P0001', 'Vous avez déjà fait votre pioche miracle aujourd''hui.', 'deuxième pioche du jour : refusée');
select tests.logout();

select is((select count(*)::int from kollex.card_instances where owner_id = tests.id('g.p1') and origin = 'miracle'), 1, 'pioche : un exemplaire « miracle » créé');
select is((select sum(points)::int from kollex.bonus_points where user_id = tests.id('g.p2')), 1, 'pioche : +1 point bonus au propriétaire du paquet');
select ok(exists (select 1 from kollex.notifications where user_id = tests.id('g.p2') and type = 'miracle_picked'), 'pioche : le propriétaire est prévenu');
select is((select packs_without_epic from kollex_private.pity_counters where user_id = tests.id('g.p1')),
          (select packs_without_epic from pity_before),
  'pioche : le compteur de rattrapage n''est pas touché');

select tests.login_as('g.admin');
select ok(jsonb_array_length(kollex.miracle_offer() -> 'packs') >= 1, 'l''admin joue : il a sa pioche miracle');
select tests.logout();
select tests.login_as('a.m1');
select throws_ok('select kollex.miracle_offer()', '42501', 'Module indisponible.', 'CSE sans Kollex actif : pas de pioche');
select tests.logout();

-- Lendemain : nouvelle offre, nouvelle pioche possible.
select set_config('app.fake_now', '2027-03-02 10:00:00+01', true);
select tests.login_as('g.p2');
select lives_ok('select kollex.open_pack()', 'le lendemain, p2 ouvre son paquet');
select tests.logout();
select tests.login_as('g.p1');
select ok((select jsonb_array_length(kollex.miracle_offer() -> 'packs')) >= 1, 'le lendemain : nouvelle offre');
select ok((select (kollex.miracle_offer() ->> 'already_picked')::boolean) = false, 'le lendemain : pioche de nouveau possible');
select tests.logout();

-- Offre vide : rien n'est figé, la pioche se remplit dès qu'un collègue ouvre son paquet.
select tests.make_game_org('h');
select tests.login_as('h.p1');
select is((select jsonb_array_length(kollex.miracle_offer() -> 'packs')), 0, 'offre vide quand aucun collègue n''a ouvert de paquet');
select tests.logout();
select is((select count(*)::int from kollex.miracle_offers where user_id = tests.id('h.p1')), 0, 'offre vide : rien n''est enregistré');
select tests.login_as('h.p2');
select lives_ok('select kollex.open_pack()', 'un collègue ouvre ensuite son paquet');
select tests.logout();
-- Tirage aléatoire : une Légendaire ou un ticket d'or exclurait ce paquet de la pioche.
-- On le remplace par 5 Communes, comme pour les paquets du CSE g.
update kollex.pack_cards pc set card_id = tests.id('cat.common'), gold_ticket_id = null
 where pc.org_id = tests.id('h.org');
select tests.login_as('h.p1');
select is((select jsonb_array_length(kollex.miracle_offer() -> 'packs')), 1, 'appel suivant : le paquet du collègue est proposé');
select tests.logout();
select is((select count(*)::int from kollex.miracle_offers where user_id = tests.id('h.p1')), 1, 'offre non vide : figée pour la journée');

select * from finish();
rollback;
