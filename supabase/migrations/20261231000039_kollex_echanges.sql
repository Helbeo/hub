-- =============================================================================
-- HUB — KOLLEX K2b — Migration 39 : échanges et pioche miracle
-- -----------------------------------------------------------------------------
-- Reprise des fonctions de Kollex, règles inchangées (cahier des charges v0.6) :
--   • échange 1 carte contre 1 de même rareté, entre membres du même CSE ;
--   • 1 offre envoyée par jour (jour de Paris), offres reçues illimitées ;
--   • limite hebdomadaire par rareté (Épique : 1 par semaine) ; Légendaires non
--     échangeables ; cartes verrouillées pendant l'offre ; expiration après 48 h
--     (tâche kollex_expire_trades, toutes les 15 minutes) ;
--   • pioche miracle : 1 par jour parmi 10 paquets ouverts par des collègues dans les
--     24 h (sans ticket d'or ni Légendaire) ; carte choisie à l'aveugle, copie créée ;
--     le collègue gagne 1 point bonus.
-- Différences voulues : l'admin du CSE joue (décision du 13/12/2026) ; départ d'un
-- membre : ses offres en attente sont annulées par un déclencheur (dans Kollex,
-- remove_member le faisait), l'autre joueur récupère sa carte et est prévenu.
-- Plan : docs/phases/plan-k2.md. Vérifié par supabase/tests/92_kollex_echanges.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Aides internes
-- -----------------------------------------------------------------------------
create function kollex_private.trades_enabled(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.trades_enabled from kollex.org_state s where s.org_id = p_org), true)
$$;

comment on function kollex_private.trades_enabled(uuid) is 'Vrai si les échanges sont ouverts dans ce CSE. Interne.';

-- Déverrouille un exemplaire s'il n'est plus engagé dans aucune offre en attente.
create function kollex_private.unlock_if_free(p_instance uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update kollex.card_instances ci
     set locked = false
   where ci.id = p_instance
     and not exists (select 1 from kollex.trades t
                      where t.status = 'pending'
                        and (t.offered_instance = p_instance or t.requested_instance = p_instance))
$$;

comment on function kollex_private.unlock_if_free(uuid) is 'Déverrouille un exemplaire libre de toute offre. Interne.';

create function kollex_private.instance_card(p_instance uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('instance_id', ci.id, 'card_id', c.id, 'number', c.number, 'name', c.name,
                            'image_path', c.image_path, 'rarity_id', c.rarity_id)
    from kollex.card_instances ci join kollex.cards c on c.id = ci.card_id
   where ci.id = p_instance
$$;

comment on function kollex_private.instance_card(uuid) is 'Carte d''un exemplaire (pour les écrans d''échange). Interne.';

-- Échanges de la semaine (Paris) pour une rareté : offres envoyées en attente ou
-- acceptées, offres reçues acceptées.
create function kollex_private.weekly_trades(p_user uuid, p_rarity smallint, p_exclude uuid default null)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)
    from kollex.trades t
   where t.rarity_id = p_rarity
     and t.id is distinct from p_exclude
     and (
       (t.from_user = p_user and t.status in ('pending', 'accepted') and t.paris_day >= kollex_private.paris_week_start())
       or
       (t.to_user = p_user and t.status = 'accepted'
        and (t.resolved_at at time zone 'Europe/Paris')::date >= kollex_private.paris_week_start())
     )
$$;

comment on function kollex_private.weekly_trades(uuid, smallint, uuid) is 'Échanges de la semaine pour une rareté. Interne.';

create function kollex_private.check_weekly_limit(p_user uuid, p_rarity smallint, p_exclude uuid default null, p_who text default 'Vous')
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare r kollex.rarities;
begin
  select * into r from kollex.rarities where id = p_rarity;
  if r.weekly_trade_limit is not null and kollex_private.weekly_trades(p_user, p_rarity, p_exclude) >= r.weekly_trade_limit then
    raise exception '% avez déjà atteint la limite de % échange(s) de carte « % » cette semaine.',
      p_who, r.weekly_trade_limit, r.name;
  end if;
end
$$;

comment on function kollex_private.check_weekly_limit(uuid, smallint, uuid, text) is 'Refuse si la limite hebdomadaire est atteinte. Interne.';

-- Membre de ce CSE (pour cibler un autre joueur).
create function kollex_private.member_of(p_org uuid, p_user uuid)
returns platform.memberships
language sql
stable
security definer
set search_path = ''
as $$
  select m.* from platform.memberships m where m.user_id = p_user and m.org_id = p_org
$$;

comment on function kollex_private.member_of(uuid, uuid) is 'Ligne de membre si ce compte est membre de ce CSE. Interne.';

-- -----------------------------------------------------------------------------
-- 2. Départ d'un membre : ses offres en attente sont annulées
-- -----------------------------------------------------------------------------
-- La cascade (K1) supprime ses exemplaires et efface son nom des échanges : une offre
-- en attente qui perd un joueur ou un exemplaire est annulée, l'autre exemplaire
-- est déverrouillé et l'autre joueur prévenu (sauf suppression du CSE entier).
create function kollex_private.trades_orphan_cancel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending' and new.status = 'pending'
     and (new.from_user is null or new.to_user is null
          or new.offered_instance is null or new.requested_instance is null) then
    new.status := 'cancelled';
    new.resolved_at := kollex_private.now();
  end if;
  return new;
end
$$;

create trigger trades_orphan_cancel before update on kollex.trades
  for each row execute function kollex_private.trades_orphan_cancel();

create function kollex_private.trades_orphan_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending' and new.status = 'cancelled'
     and (new.from_user is null or new.to_user is null
          or new.offered_instance is null or new.requested_instance is null) then
    perform kollex_private.unlock_if_free(new.offered_instance);
    perform kollex_private.unlock_if_free(new.requested_instance);
    if exists (select 1 from platform.organizations o where o.id = new.org_id) then
      if new.from_user is not null and (kollex_private.member_of(new.org_id, new.from_user)).user_id is not null then
        perform kollex_private.notify(new.org_id, new.from_user, 'trade_cancelled',
          jsonb_build_object('trade_id', new.id, 'reason', 'member_left'));
      end if;
      if new.to_user is not null and (kollex_private.member_of(new.org_id, new.to_user)).user_id is not null then
        perform kollex_private.notify(new.org_id, new.to_user, 'trade_cancelled',
          jsonb_build_object('trade_id', new.id, 'reason', 'member_left'));
      end if;
    end if;
  end if;
  return null;
end
$$;

create trigger trades_orphan_notify after update on kollex.trades
  for each row execute function kollex_private.trades_orphan_notify();

-- -----------------------------------------------------------------------------
-- 3. Échanges (API)
-- -----------------------------------------------------------------------------
create function kollex.create_trade(p_offered uuid, p_requested uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v        platform.memberships := kollex_private.me_player();
  v_now    timestamptz := kollex_private.now();
  v_today  date := kollex_private.paris_today();
  v_off    kollex.card_instances;
  v_req    kollex.card_instances;
  v_r_off  kollex.rarities;
  v_r_req  smallint;
  v_trade  uuid;
begin
  if not kollex_private.trades_enabled(v.org_id) then
    raise exception 'Les échanges sont désactivés dans votre CSE.';
  end if;
  if p_offered = p_requested then
    raise exception 'Choisissez deux cartes différentes.';
  end if;

  -- Verrouillage des deux exemplaires, dans un ordre fixe.
  perform 1 from kollex.card_instances where id in (p_offered, p_requested) order by id for update;
  select * into v_off from kollex.card_instances where id = p_offered;
  select * into v_req from kollex.card_instances where id = p_requested;

  if v_off.id is null or v_off.org_id <> v.org_id or v_off.owner_id <> v.user_id then
    raise exception 'La carte proposée ne vous appartient pas.';
  end if;
  if v_req.id is null or v_req.org_id <> v.org_id or v_req.owner_id = v.user_id then
    raise exception 'La carte demandée doit appartenir à un autre joueur de votre CSE.';
  end if;
  if v_off.locked or v_req.locked then
    raise exception 'Une des deux cartes est déjà engagée dans une offre en attente.';
  end if;

  select r.* into v_r_off from kollex.cards c join kollex.rarities r on r.id = c.rarity_id where c.id = v_off.card_id;
  select c.rarity_id into v_r_req from kollex.cards c where c.id = v_req.card_id;
  if v_r_off.id <> v_r_req then
    raise exception 'Les deux cartes doivent être de la même rareté.';
  end if;
  if not v_r_off.tradable then
    raise exception 'Les cartes « % » ne s''échangent pas.', v_r_off.name;
  end if;

  if exists (select 1 from kollex.trades where from_user = v.user_id and paris_day = v_today) then
    raise exception 'Vous avez déjà envoyé une offre d''échange aujourd''hui. Revenez demain !';
  end if;
  perform kollex_private.check_weekly_limit(v.user_id, v_r_off.id);

  update kollex.card_instances set locked = true where id in (p_offered, p_requested);

  insert into kollex.trades (org_id, from_user, to_user, offered_instance, requested_instance,
                             rarity_id, paris_day, expires_at, created_at)
  values (v.org_id, v.user_id, v_req.owner_id, p_offered, p_requested, v_r_off.id, v_today,
          v_now + make_interval(hours => kollex_private.config_num('trade_ttl_hours')::int), v_now)
  returning id into v_trade;

  perform kollex_private.notify(v.org_id, v_req.owner_id, 'trade_received',
    jsonb_build_object('trade_id', v_trade, 'from_user', v.user_id, 'from_name', v.display_name));

  return jsonb_build_object('trade_id', v_trade, 'status', 'pending',
    'expires_at', v_now + make_interval(hours => kollex_private.config_num('trade_ttl_hours')::int));
end
$$;

comment on function kollex.create_trade(uuid, uuid) is
  'Propose un échange : sa carte contre celle d''un collègue, même rareté ; 1 offre envoyée par jour.';

create function kollex.respond_trade(p_trade_id uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v      platform.memberships := kollex_private.me_player();
  v_now  timestamptz := kollex_private.now();
  t      kollex.trades;
  v_off  kollex.card_instances;
  v_req  kollex.card_instances;
  v_r    kollex.rarities;
  o      record;
begin
  select * into t from kollex.trades where id = p_trade_id and org_id = v.org_id for update;
  if not found or t.to_user is distinct from v.user_id then
    raise exception 'Seul le destinataire peut répondre à cette offre.';
  end if;
  if t.status <> 'pending' then
    raise exception 'Cette offre n''est plus en attente.';
  end if;
  if t.expires_at <= v_now then
    raise exception 'Cette offre a expiré.';
  end if;

  perform 1 from kollex.card_instances where id in (t.offered_instance, t.requested_instance) order by id for update;

  if not p_accept then
    update kollex.trades set status = 'refused', resolved_at = v_now where id = t.id;
    perform kollex_private.unlock_if_free(t.offered_instance);
    perform kollex_private.unlock_if_free(t.requested_instance);
    perform kollex_private.notify(t.org_id, t.from_user, 'trade_refused', jsonb_build_object('trade_id', t.id, 'by_name', v.display_name));
    return jsonb_build_object('trade_id', t.id, 'status', 'refused');
  end if;

  -- Acceptation : on revérifie tout.
  if not kollex_private.trades_enabled(t.org_id) then
    raise exception 'Les échanges sont désactivés dans votre CSE.';
  end if;
  select * into v_off from kollex.card_instances where id = t.offered_instance;
  select * into v_req from kollex.card_instances where id = t.requested_instance;
  if v_off.owner_id is distinct from t.from_user or v_req.owner_id is distinct from t.to_user then
    raise exception 'Une des deux cartes a changé de propriétaire : l''échange est impossible.';
  end if;
  select * into v_r from kollex.rarities where id = t.rarity_id;
  if not v_r.tradable then
    raise exception 'Les cartes « % » ne s''échangent pas.', v_r.name;
  end if;
  if (select rarity_id from kollex.cards where id = v_off.card_id) <> t.rarity_id
     or (select rarity_id from kollex.cards where id = v_req.card_id) <> t.rarity_id then
    raise exception 'Les deux cartes doivent être de la même rareté.';
  end if;
  perform kollex_private.check_weekly_limit(v.user_id, t.rarity_id, t.id);

  -- Échange des propriétaires, en une seule transaction.
  update kollex.card_instances set owner_id = t.to_user,   locked = false where id = t.offered_instance;
  update kollex.card_instances set owner_id = t.from_user, locked = false where id = t.requested_instance;
  insert into kollex.instance_history (org_id, instance_id, from_owner, to_owner, reason, trade_id, created_at) values
    (t.org_id, t.offered_instance,   t.from_user, t.to_user,   'trade', t.id, v_now),
    (t.org_id, t.requested_instance, t.to_user,   t.from_user, 'trade', t.id, v_now);
  update kollex.trades set status = 'accepted', resolved_at = v_now where id = t.id;

  -- Les autres offres en attente sur ces exemplaires sont annulées.
  for o in
    update kollex.trades
       set status = 'cancelled', resolved_at = v_now
     where status = 'pending' and id <> t.id
       and (offered_instance in (t.offered_instance, t.requested_instance)
            or requested_instance in (t.offered_instance, t.requested_instance))
    returning *
  loop
    perform kollex_private.unlock_if_free(o.offered_instance);
    perform kollex_private.unlock_if_free(o.requested_instance);
    perform kollex_private.notify(o.org_id, o.from_user, 'trade_cancelled', jsonb_build_object('trade_id', o.id));
  end loop;

  perform kollex_private.notify(t.org_id, t.from_user, 'trade_accepted', jsonb_build_object('trade_id', t.id, 'by_name', v.display_name));

  -- Quête « échange » validée pour les deux joueurs.
  perform kollex_private.complete_quest(t.org_id, t.from_user, 'trade');
  perform kollex_private.complete_quest(t.org_id, t.to_user, 'trade');
  perform kollex_private.award_daily_token(t.org_id, t.from_user);
  perform kollex_private.award_daily_token(t.org_id, t.to_user);
  perform kollex_private.evaluate_badges(t.org_id, t.from_user, jsonb_build_object('event', 'trade'));
  perform kollex_private.evaluate_badges(t.org_id, t.to_user, jsonb_build_object('event', 'trade'));

  return jsonb_build_object('trade_id', t.id, 'status', 'accepted');
end
$$;

comment on function kollex.respond_trade(uuid, boolean) is
  'Le destinataire accepte (échange des cartes, quête « échange ») ou refuse une offre.';

create function kollex.cancel_trade(p_trade_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v platform.memberships := kollex_private.me_player();
  t kollex.trades;
begin
  select * into t from kollex.trades where id = p_trade_id and org_id = v.org_id for update;
  if not found or t.from_user is distinct from v.user_id then
    raise exception 'Seul l''expéditeur peut annuler cette offre.';
  end if;
  if t.status <> 'pending' then
    raise exception 'Cette offre n''est plus en attente.';
  end if;
  update kollex.trades set status = 'cancelled', resolved_at = kollex_private.now() where id = t.id;
  perform kollex_private.unlock_if_free(t.offered_instance);
  perform kollex_private.unlock_if_free(t.requested_instance);
  perform kollex_private.notify(t.org_id, t.to_user, 'trade_cancelled', jsonb_build_object('trade_id', t.id));
  return jsonb_build_object('trade_id', t.id, 'status', 'cancelled');
end
$$;

comment on function kollex.cancel_trade(uuid) is 'L''expéditeur annule son offre en attente.';

-- Clôture des offres expirées (tâche kollex_expire_trades).
create function kollex_private.expire_trades()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
  n int := 0;
begin
  for o in
    update kollex.trades
       set status = 'expired', resolved_at = kollex_private.now()
     where status = 'pending' and expires_at <= kollex_private.now()
    returning *
  loop
    perform kollex_private.unlock_if_free(o.offered_instance);
    perform kollex_private.unlock_if_free(o.requested_instance);
    perform kollex_private.notify(o.org_id, o.from_user, 'trade_expired', jsonb_build_object('trade_id', o.id));
    n := n + 1;
  end loop;
  return n;
end
$$;

comment on function kollex_private.expire_trades() is 'Clôt les offres d''échange expirées (tous les CSE). Tâche planifiée.';

-- -----------------------------------------------------------------------------
-- 4. Lectures des échanges (API)
-- -----------------------------------------------------------------------------
create function kollex.get_trades()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v     platform.memberships := kollex_private.me();
  v_now timestamptz := kollex_private.now();
begin
  return (
    with mine as (
      select t.*,
             case when t.from_user = v.user_id then 'sent' else 'received' end as direction,
             case when t.from_user = v.user_id then t.to_user else t.from_user end as other_id
        from kollex.trades t
       where t.org_id = v.org_id and (t.from_user = v.user_id or t.to_user = v.user_id)
    ),
    rows as (
      select m.id, m.status, m.direction, m.created_at, m.expires_at, m.resolved_at,
             -- Une offre en attente dont l'heure est passée est présentée comme expirée
             -- (la tâche planifiée la clôture dans les 15 minutes).
             (m.status = 'pending' and m.expires_at <= v_now) as is_expired_now,
             jsonb_build_object(
               'id', m.id, 'status', case when m.status = 'pending' and m.expires_at <= v_now then 'expired' else m.status end,
               'direction', m.direction, 'created_at', m.created_at, 'expires_at', m.expires_at,
               'resolved_at', m.resolved_at,
               'other', (select jsonb_build_object('id', p.user_id, 'display_name', p.display_name)
                           from platform.memberships p where p.user_id = m.other_id and p.org_id = v.org_id),
               'give', kollex_private.instance_card(case when m.direction = 'sent' then m.offered_instance else m.requested_instance end),
               'get',  kollex_private.instance_card(case when m.direction = 'sent' then m.requested_instance else m.offered_instance end)
             ) as j
        from mine m
    )
    select jsonb_build_object(
      'trades_enabled', kollex_private.trades_enabled(v.org_id),
      'next_offer_at', case when exists (select 1 from kollex.trades where from_user = v.user_id and paris_day = kollex_private.paris_today())
                            then kollex_private.next_paris_midnight() end,
      'received', coalesce((select jsonb_agg(j order by expires_at) from rows
                             where status = 'pending' and not is_expired_now and direction = 'received'), '[]'::jsonb),
      'sent',     coalesce((select jsonb_agg(j order by expires_at) from rows
                             where status = 'pending' and not is_expired_now and direction = 'sent'), '[]'::jsonb),
      'history',  coalesce((select jsonb_agg(j order by coalesce(resolved_at, expires_at) desc)
                              from (select * from rows where status <> 'pending' or is_expired_now
                                     order by coalesce(resolved_at, expires_at) desc limit 50) h), '[]'::jsonb)
    )
  );
end
$$;

comment on function kollex.get_trades() is 'Mes échanges : reçus et envoyés en attente, historique (50 derniers).';

create function kollex.get_trade_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v      platform.memberships := kollex_private.me();
  v_sent boolean;
begin
  v_sent := exists (select 1 from kollex.trades where from_user = v.user_id and paris_day = kollex_private.paris_today());
  return jsonb_build_object(
    'trades_enabled', kollex_private.trades_enabled(v.org_id),
    'offer_sent_today', v_sent,
    'next_offer_at', case when v_sent then kollex_private.next_paris_midnight() end,
    'received_pending', (select count(*) from kollex.trades
                          where to_user = v.user_id and org_id = v.org_id and status = 'pending' and expires_at > kollex_private.now())
  );
end
$$;

comment on function kollex.get_trade_status() is 'État des échanges de l''appelant (offre du jour envoyée, offres reçues en attente).';

-- Proposer un échange pour la carte d'un collègue : ses cartes proposables, ou la
-- raison du blocage.
create function kollex.get_trade_options(p_owner uuid, p_card_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v       platform.memberships := kollex_private.me();
  o       platform.memberships;
  c       kollex.cards;
  r       kollex.rarities;
  v_inst  uuid;
  v_owned int;
  v_code  text;
  v_msg   text;
  v_next  timestamptz;
begin
  o := kollex_private.member_of(v.org_id, p_owner);
  if o.user_id is null or o.user_id = v.user_id then
    raise exception 'Ce joueur est introuvable.';
  end if;
  select * into c from kollex.cards where id = p_card_id;
  select count(*) into v_owned from kollex.card_instances where org_id = v.org_id and owner_id = o.user_id and card_id = p_card_id;
  if c.id is null or v_owned = 0 then
    raise exception 'Ce joueur ne possède pas cette carte.';
  end if;
  select * into r from kollex.rarities where id = c.rarity_id;

  select id into v_inst from kollex.card_instances
   where org_id = v.org_id and owner_id = o.user_id and card_id = c.id and not locked
   order by created_at, id limit 1;

  if exists (select 1 from kollex.trades where from_user = v.user_id and paris_day = kollex_private.paris_today()) then
    v_next := kollex_private.next_paris_midnight();
  end if;

  if not kollex_private.trades_enabled(v.org_id) then
    v_code := 'trades_disabled'; v_msg := 'Les échanges sont désactivés dans votre CSE.';
  elsif not r.tradable then
    v_code := 'not_tradable'; v_msg := format('Les cartes « %s » ne s''échangent pas.', r.name);
  elsif v_inst is null then
    v_code := 'locked'; v_msg := 'Cette carte est déjà engagée dans une offre en attente.';
  elsif v_next is not null then
    v_code := 'offer_sent'; v_msg := 'Vous avez déjà envoyé une offre d''échange aujourd''hui. Revenez demain !';
  elsif r.weekly_trade_limit is not null and kollex_private.weekly_trades(v.user_id, r.id) >= r.weekly_trade_limit then
    v_code := 'weekly_limit';
    v_msg := format('Vous avez déjà atteint la limite de %s échange(s) de carte « %s » cette semaine.', r.weekly_trade_limit, r.name);
  end if;

  return jsonb_build_object(
    'owner', jsonb_build_object('id', o.user_id, 'display_name', o.display_name),
    'requested', jsonb_build_object('card_id', c.id, 'number', c.number, 'name', c.name, 'image_path', c.image_path,
                                    'rarity_id', c.rarity_id, 'instance_id', v_inst),
    'blocked', case when v_code is null then null else jsonb_build_object('code', v_code, 'message', v_msg) end,
    'next_offer_at', v_next,
    'my_cards', case when v_code is not null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('card_id', x.card_id, 'number', x.number, 'name', x.name,
                                          'image_path', x.image_path, 'rarity_id', x.rarity_id,
                                          'instance_id', x.instance_id, 'copies_free', x.copies_free)
                       order by (x.org_id is not null), x.number)
        from (
          select cc.id as card_id, cc.number, cc.name, cc.image_path, cc.rarity_id, cc.org_id,
                 (array_agg(ci.id order by ci.created_at, ci.id))[1] as instance_id,
                 count(*)::int as copies_free
            from kollex.card_instances ci join kollex.cards cc on cc.id = ci.card_id
           where ci.org_id = v.org_id and ci.owner_id = v.user_id and not ci.locked and cc.rarity_id = c.rarity_id
           group by cc.id
        ) x), '[]'::jsonb) end
  );
end
$$;

comment on function kollex.get_trade_options(uuid, uuid) is
  'Échange possible pour la carte d''un collègue : mes cartes de même rareté, ou la raison du blocage.';

-- Cartes engagées dans une offre (les siennes, ou celles d'un collègue du CSE).
create function kollex.get_locked_cards(p_user uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v        platform.memberships := kollex_private.me();
  v_target platform.memberships := kollex_private.member_of(v.org_id, coalesce(p_user, v.user_id));
begin
  if v_target.user_id is null then
    raise exception 'Ce joueur est introuvable.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('card_id', card_id, 'locked', locked, 'copies', copies))
      from (select ci.card_id, count(*) filter (where ci.locked)::int as locked, count(*)::int as copies
              from kollex.card_instances ci
             where ci.org_id = v.org_id and ci.owner_id = v_target.user_id
             group by ci.card_id
            having bool_or(ci.locked)) x), '[]'::jsonb);
end
$$;

comment on function kollex.get_locked_cards(uuid) is 'Cartes engagées dans une offre en attente (par carte : verrouillées / exemplaires).';

-- -----------------------------------------------------------------------------
-- 5. Pioche miracle (API)
-- -----------------------------------------------------------------------------
create function kollex.miracle_offer()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v           platform.memberships := kollex_private.me_player();
  v_now       timestamptz := kollex_private.now();
  v_today     date := kollex_private.paris_today();
  v_ids       uuid[];
  v_legendary smallint := (select id from kollex.rarities where code = 'legendary');
begin
  select pack_ids into v_ids from kollex.miracle_offers where user_id = v.user_id and paris_day = v_today;

  if v_ids is null then
    select coalesce(array_agg(id), '{}') into v_ids
      from (
        select po.id
          from kollex.pack_openings po
         where po.org_id = v.org_id
           and po.user_id <> v.user_id
           and po.created_at >= v_now - make_interval(hours => kollex_private.config_num('miracle_window_hours')::int)
           and po.created_at <= v_now
           and not exists (select 1 from kollex.pack_cards pc
                            where pc.pack_id = po.id and pc.gold_ticket_id is not null)
           and not exists (select 1 from kollex.pack_cards pc
                             join kollex.cards c on c.id = pc.card_id
                            where pc.pack_id = po.id and c.rarity_id >= v_legendary)
         order by random()
         limit kollex_private.config_num('miracle_offer_size')::int
      ) s;
    if cardinality(v_ids) > 0 then
      insert into kollex.miracle_offers (org_id, user_id, paris_day, pack_ids, created_at)
      values (v.org_id, v.user_id, v_today, v_ids, v_now);
    end if;
  end if;

  return jsonb_build_object(
    'paris_day', v_today,
    'already_picked', exists (select 1 from kollex.miracle_picks where user_id = v.user_id and paris_day = v_today),
    'packs', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pack_id', po.id,
               'owner_id', po.user_id,
               'owner_name', p.display_name,
               'cards', (select jsonb_agg(jsonb_build_object(
                                  'position', pc.position, 'card_id', c.id, 'number', c.number,
                                  'name', c.name, 'rarity_id', c.rarity_id, 'image_path', c.image_path)
                                order by pc.position)
                           from kollex.pack_cards pc join kollex.cards c on c.id = pc.card_id
                          where pc.pack_id = po.id))
             order by array_position(v_ids, po.id))
        from kollex.pack_openings po
        join platform.memberships p on p.user_id = po.user_id and p.org_id = po.org_id
       where po.id = any (v_ids) and po.org_id = v.org_id
    ), '[]')
  );
end
$$;

comment on function kollex.miracle_offer() is
  'Pioche miracle du jour : 10 paquets ouverts par des collègues dans les 24 h (sans ticket d''or ni Légendaire).';

create function kollex.miracle_pick(p_pack_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v        platform.memberships := kollex_private.me_player();
  v_now    timestamptz := kollex_private.now();
  v_today  date := kollex_private.paris_today();
  v_owner  uuid;
  v_card   kollex.cards;
  v_inst   uuid;
  v_pick   uuid;
  v_badges uuid[];
begin
  if exists (select 1 from kollex.miracle_picks where user_id = v.user_id and paris_day = v_today) then
    raise exception 'Vous avez déjà fait votre pioche miracle aujourd''hui.';
  end if;
  if not exists (select 1 from kollex.miracle_offers
                  where user_id = v.user_id and paris_day = v_today and p_pack_id = any (pack_ids)) then
    raise exception 'Ce paquet ne fait pas partie de votre pioche du jour.';
  end if;
  select user_id into v_owner from kollex.pack_openings where id = p_pack_id and org_id = v.org_id;
  if v_owner is null then
    raise exception 'Ce paquet n''est plus disponible.';
  end if;

  select c.* into v_card
    from kollex.pack_cards pc join kollex.cards c on c.id = pc.card_id
   where pc.pack_id = p_pack_id
   order by random()
   limit 1;

  insert into kollex.card_instances (org_id, card_id, owner_id, origin, created_at)
  values (v.org_id, v_card.id, v.user_id, 'miracle', v_now)
  returning id into v_inst;
  insert into kollex.instance_history (org_id, instance_id, from_owner, to_owner, reason, created_at)
  values (v.org_id, v_inst, null, v.user_id, 'miracle', v_now);
  insert into kollex.miracle_picks (org_id, user_id, paris_day, pack_id, card_id, instance_id, created_at)
  values (v.org_id, v.user_id, v_today, p_pack_id, v_card.id, v_inst, v_now)
  returning id into v_pick;

  -- Le propriétaire du paquet gagne des points bonus (s'il est toujours membre du CSE).
  if (kollex_private.member_of(v.org_id, v_owner)).user_id is not null then
    insert into kollex.bonus_points (org_id, user_id, points, reason, ref_id, created_at)
    values (v.org_id, v_owner, kollex_private.config_num('miracle_bonus_points')::int, 'miracle_picked', v_pick, v_now);
    perform kollex_private.notify(v.org_id, v_owner, 'miracle_picked',
      jsonb_build_object('by_user', v.user_id, 'by_name', v.display_name, 'card_id', v_card.id, 'card_name', v_card.name));
  end if;

  v_badges := kollex_private.evaluate_badges(v.org_id, v.user_id, jsonb_build_object('event', 'miracle_pick'));

  return jsonb_build_object(
    'instance_id', v_inst,
    'card', jsonb_build_object('card_id', v_card.id, 'number', v_card.number, 'name', v_card.name,
                               'rarity_id', v_card.rarity_id, 'image_path', v_card.image_path),
    'from_user', v_owner,
    'new_badges', to_jsonb(v_badges)
  );
end
$$;

comment on function kollex.miracle_pick(uuid) is
  'Pioche miracle : une carte à l''aveugle dans le paquet choisi (copie créée) ; le collègue gagne 1 point bonus.';

-- -----------------------------------------------------------------------------
-- 6. Tâche planifiée (préfixe du module)
-- -----------------------------------------------------------------------------
select cron.schedule('kollex_expire_trades', '*/15 * * * *', 'select kollex_private.expire_trades()');

-- -----------------------------------------------------------------------------
-- 7. Droits
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema kollex, kollex_private from public, anon, authenticated, service_role;

grant execute on function
  kollex_private.in_my_org(uuid),
  kollex_private.is_admin_of(uuid),
  kollex_private.is_mine(uuid, uuid),
  kollex_private.can_play(),
  kollex_private.is_my_pack(uuid),
  kollex_private.won_ticket(uuid),
  kollex_private.has_badge(uuid)
to authenticated;

grant execute on function
  kollex.record_login(),
  kollex.open_pack(uuid),
  kollex.get_pack(uuid),
  kollex.get_today(),
  kollex.redeem_tokens(),
  kollex.get_settings(),
  kollex.create_trade(uuid, uuid),
  kollex.respond_trade(uuid, boolean),
  kollex.cancel_trade(uuid),
  kollex.get_trades(),
  kollex.get_trade_status(),
  kollex.get_trade_options(uuid, uuid),
  kollex.get_locked_cards(uuid),
  kollex.miracle_offer(),
  kollex.miracle_pick(uuid)
to authenticated;
