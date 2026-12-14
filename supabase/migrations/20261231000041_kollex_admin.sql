-- =============================================================================
-- HUB — KOLLEX K2d — Migration 41 : administration du jeu
-- -----------------------------------------------------------------------------
-- Reprise des fonctions de l'admin de Kollex, règles inchangées (cahier des charges
-- v0.6) : lancement du jeu (définitif), échanges ouverts ou fermés, exclusions du
-- catalogue (minimum par rareté), cadeaux (carte, paquet bonus avec ou sans date
-- d'expiration), tickets d'or (création, prolongation, remise, fin automatique +
-- tâche kollex_close_gold_tickets), badges du CSE (manuels ou automatiques, secrets
-- ou non), barème des raretés (super-admin). Chaque action est inscrite au journal
-- du HUB (platform.audit_log, actions préfixées « kollex_ »).
-- Différences voulues :
--   • l'admin du CSE joue (décision du 13/12/2026) : il peut se donner une carte, un
--     paquet ou un badge, et figure parmi les destinataires « tout le CSE » ; c'est
--     journalisé, sans blocage (plan d'intégration). Le « compte joueur relié » de
--     Kollex (admin_player_links) n'existe plus ;
--   • gains des tickets d'or : l'admin est prévenu d'une réclamation, sauf la sienne ;
--   • images des tickets d'or (bucket kollex-tickets-or) : lecture limitée aux admins
--     du CSE et au gagnant du lot (comme dans Kollex ; K1 l'ouvrait à tout le CSE) ;
--     dépôt par les admins, dans le dossier de leur CSE.
-- Plan : docs/phases/plan-k2.md. Vérifié par supabase/tests/94_kollex_admin.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Aides internes
-- -----------------------------------------------------------------------------
-- Membre visé par une action de l'admin : de son CSE (l'admin lui-même compris).
create function kollex_private.target_member(p_org uuid, p_user uuid)
returns platform.memberships
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v platform.memberships := kollex_private.member_of(p_org, p_user);
begin
  if v.user_id is null then
    raise exception 'Ce compte n''est pas membre de votre CSE.' using errcode = 'insufficient_privilege';
  end if;
  return v;
end
$$;

comment on function kollex_private.target_member(uuid, uuid) is
  'Membre de ce CSE visé par une action de l''admin, sinon refus (42501). Interne.';

-- Annule les offres en attente d'un CSE (échanges fermés) : cartes déverrouillées,
-- joueurs prévenus.
create function kollex_private.cancel_pending_trades(p_org uuid, p_reason text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  o     record;
  n     int := 0;
  v_now timestamptz := kollex_private.now();
begin
  perform 1 from kollex.card_instances ci
   where ci.id in (select unnest(array[t.offered_instance, t.requested_instance])
                     from kollex.trades t where t.org_id = p_org and t.status = 'pending')
   order by ci.id
   for update;

  for o in
    update kollex.trades
       set status = 'cancelled', resolved_at = v_now
     where org_id = p_org and status = 'pending'
    returning *
  loop
    perform kollex_private.unlock_if_free(o.offered_instance);
    perform kollex_private.unlock_if_free(o.requested_instance);
    perform kollex_private.notify(o.org_id, o.from_user, 'trade_cancelled',
      jsonb_build_object('trade_id', o.id, 'reason', p_reason));
    perform kollex_private.notify(o.org_id, o.to_user, 'trade_cancelled',
      jsonb_build_object('trade_id', o.id, 'reason', p_reason));
    n := n + 1;
  end loop;
  return n;
end
$$;

comment on function kollex_private.cancel_pending_trades(uuid, text) is
  'Annule les offres en attente du CSE, déverrouille les cartes, prévient les joueurs. Interne.';

-- -----------------------------------------------------------------------------
-- 2. Lancement du jeu et réglages
-- -----------------------------------------------------------------------------
create function kollex.launch_game()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v     platform.memberships := kollex_private.me_admin();
  s     kollex.org_state;
  v_now timestamptz := kollex_private.now();
  m     record;
begin
  insert into kollex.org_state (org_id) values (v.org_id) on conflict (org_id) do nothing;
  select * into s from kollex.org_state where org_id = v.org_id for update;
  if s.launched_at is not null then
    raise exception 'Le jeu est déjà lancé dans votre CSE (depuis le %).',
      to_char(s.launched_at at time zone 'Europe/Paris', 'DD/MM/YYYY à HH24:MI');
  end if;
  if not exists (select 1 from kollex.sets where org_id = v.org_id and is_base) then
    raise exception 'Impossible de lancer le jeu : votre CSE n''a pas encore de collection de base.';
  end if;
  if not exists (select 1 from kollex_private.drawable_cards_for(v.org_id)) then
    raise exception 'Impossible de lancer le jeu : aucune carte n''est tirable dans votre CSE.';
  end if;

  update kollex.org_state set launched_at = v_now where org_id = v.org_id;
  for m in select user_id from platform.memberships where org_id = v.org_id and user_id <> v.user_id loop
    perform kollex_private.notify(v.org_id, m.user_id, 'game_launched', '{}'::jsonb);
  end loop;
  perform platform_private.audit(v.org_id, 'kollex_launch_game', jsonb_build_object('launched_at', v_now));
  return jsonb_build_object('launched_at', v_now);
end
$$;

comment on function kollex.launch_game() is
  'Lance le jeu dans le CSE (admin) : définitif. Il faut une collection de base et une carte tirable.';

create function kollex.update_settings(p_settings jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v           platform.memberships := kollex_private.me_admin();
  k           text;
  v_cancelled int := 0;
  v_enabled   boolean;
begin
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then
    raise exception 'Réglages invalides.';
  end if;
  for k in select jsonb_object_keys(p_settings) loop
    case k
      when 'trades_enabled' then
        if jsonb_typeof(p_settings -> k) <> 'boolean' then
          raise exception 'Le réglage « trades_enabled » doit valoir true ou false.';
        end if;
      else
        raise exception 'Réglage inconnu ou non modifiable : « % ».', k;
    end case;
  end loop;

  insert into kollex.org_state (org_id) values (v.org_id) on conflict (org_id) do nothing;
  if p_settings ? 'trades_enabled' then
    update kollex.org_state set trades_enabled = (p_settings ->> 'trades_enabled')::boolean
     where org_id = v.org_id;
    if (p_settings ->> 'trades_enabled') = 'false' then
      v_cancelled := kollex_private.cancel_pending_trades(v.org_id, 'trades_disabled');
    end if;
  end if;
  select trades_enabled into v_enabled from kollex.org_state where org_id = v.org_id;

  perform platform_private.audit(v.org_id, 'kollex_update_settings',
    p_settings || case when v_cancelled > 0 then jsonb_build_object('cancelled_trades', v_cancelled) else '{}'::jsonb end);
  return jsonb_build_object('trades_enabled', v_enabled);
end
$$;

comment on function kollex.update_settings(jsonb) is
  'Réglages du jeu du CSE (admin) : « trades_enabled ». Fermer les échanges annule les offres en attente.';

-- -----------------------------------------------------------------------------
-- 3. Exclusions du catalogue
-- -----------------------------------------------------------------------------
create function kollex.set_card_exclusion(p_card_id uuid, p_excluded boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v      platform.memberships := kollex_private.me_admin();
  c      kollex.cards;
  r      kollex.rarities;
  v_left bigint;
begin
  if p_excluded is null then
    raise exception 'Réglage invalide.';
  end if;
  select * into c from kollex.cards where id = p_card_id;
  if not found or c.org_id is not null or c.status <> 'published' then
    raise exception 'Seules les cartes publiées du catalogue peuvent être exclues.';
  end if;

  if p_excluded then
    if exists (select 1 from kollex.card_exclusions where org_id = v.org_id and card_id = c.id) then
      return jsonb_build_object('card_id', c.id, 'excluded', true);
    end if;
    select * into r from kollex.rarities where id = c.rarity_id;
    select count(*) - 1 into v_left from kollex_private.drawable_cards_for(v.org_id) d where d.rarity_id = c.rarity_id;
    if v_left < r.min_after_exclusion then
      raise exception 'Impossible d''exclure cette carte : il doit rester au moins % cartes « % » tirables (il en resterait %).',
        r.min_after_exclusion, r.name, greatest(v_left, 0);
    end if;
    insert into kollex.card_exclusions (org_id, card_id, excluded_by, created_at)
    values (v.org_id, c.id, v.user_id, kollex_private.now());
  else
    delete from kollex.card_exclusions where org_id = v.org_id and card_id = c.id;
  end if;

  perform platform_private.audit(v.org_id, 'kollex_set_card_exclusion',
    jsonb_build_object('card_id', c.id, 'excluded', p_excluded));
  return jsonb_build_object('card_id', c.id, 'excluded', p_excluded);
end
$$;

comment on function kollex.set_card_exclusion(uuid, boolean) is
  'Exclut ou réintègre une carte du catalogue dans le CSE (admin), dans la limite du minimum par rareté.';

-- -----------------------------------------------------------------------------
-- 4. Cadeaux : carte, paquet bonus, écran de l'admin
-- -----------------------------------------------------------------------------
create function kollex.give_card(p_user uuid, p_card_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v      platform.memberships := kollex_private.me_admin();
  t      platform.memberships := kollex_private.target_member(v.org_id, p_user);
  v_inst uuid;
  v_now  timestamptz := kollex_private.now();
begin
  if not exists (select 1 from kollex_private.drawable_cards_for(v.org_id) d where d.id = p_card_id) then
    raise exception 'Cette carte n''est pas disponible dans votre CSE.';
  end if;

  insert into kollex.card_instances (org_id, card_id, owner_id, origin, created_at)
  values (v.org_id, p_card_id, t.user_id, 'admin', v_now)
  returning id into v_inst;
  insert into kollex.instance_history (org_id, instance_id, from_owner, to_owner, reason, created_at)
  values (v.org_id, v_inst, null, t.user_id, 'admin', v_now);

  perform kollex_private.notify(v.org_id, t.user_id, 'card_given',
    jsonb_build_object('card_id', p_card_id, 'instance_id', v_inst));
  perform kollex_private.evaluate_badges(v.org_id, t.user_id, jsonb_build_object('event', 'card_given'));
  perform platform_private.audit(v.org_id, 'kollex_give_card',
    jsonb_build_object('user_id', t.user_id, 'card_id', p_card_id, 'instance_id', v_inst, 'at', v_now));
  return jsonb_build_object('instance_id', v_inst);
end
$$;

comment on function kollex.give_card(uuid, uuid) is
  'Donne un exemplaire d''une carte tirable à un membre du CSE (admin, lui-même compris ; journalisé).';

create function kollex.grant_pack(p_user uuid, p_expires_at timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v     platform.memberships := kollex_private.me_admin();
  v_now timestamptz := kollex_private.now();
  m     record;
  n     int := 0;
begin
  if p_expires_at is not null and p_expires_at <= v_now then
    raise exception 'La date d''expiration doit être dans le futur.';
  end if;
  if p_user is not null then
    perform kollex_private.target_member(v.org_id, p_user);
  end if;

  for m in
    select mb.user_id from platform.memberships mb
     where mb.org_id = v.org_id and (p_user is null or mb.user_id = p_user)
  loop
    insert into kollex.pack_grants (org_id, user_id, granted_by, reason, expires_at, created_at)
    values (v.org_id, m.user_id, v.user_id, 'admin', p_expires_at, v_now);
    perform kollex_private.notify(v.org_id, m.user_id, 'pack_granted', jsonb_build_object('expires_at', p_expires_at));
    n := n + 1;
  end loop;

  perform platform_private.audit(v.org_id, 'kollex_grant_pack',
    jsonb_build_object('user_id', p_user, 'expires_at', p_expires_at, 'count', n, 'at', v_now));
  return jsonb_build_object('granted', n);
end
$$;

comment on function kollex.grant_pack(uuid, timestamptz) is
  'Offre un paquet bonus à un membre, ou à tout le CSE si p_user est vide (admin ; journalisé).';

create function kollex.get_admin_gifts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v     platform.memberships := kollex_private.me_admin();
  v_now timestamptz := kollex_private.now();
begin
  return jsonb_build_object(
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.user_id, 'display_name', m.display_name) order by lower(m.display_name))
        from platform.memberships m
       where m.org_id = v.org_id
    ), '[]'::jsonb),

    'cards', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'number', c.number, 'name', c.name, 'category', c.category,
                                          'rarity_id', c.rarity_id, 'image_path', c.image_path)
                       order by (c.org_id is not null), c.number)
        from kollex_private.drawable_cards_for(v.org_id) c
    ), '[]'::jsonb),

    'pack_batches', coalesce((
      select jsonb_agg(b.j order by b.created_at desc)
        from (
          select g.created_at,
                 jsonb_build_object(
                   'created_at', g.created_at,
                   'expires_at', g.expires_at,
                   'admin_name', (select m.display_name from platform.memberships m
                                   where m.org_id = v.org_id and m.user_id = g.granted_by),
                   -- Envoi à tout le CSE : le journal de grant_pack a « user_id » vide.
                   'to_all', coalesce((select a.details ->> 'user_id' is null
                                         from platform.audit_log a
                                        where a.org_id = v.org_id and a.action = 'kollex_grant_pack'
                                          and (a.details ->> 'at')::timestamptz = g.created_at
                                        limit 1), count(*) > 1),
                   'user_name', case when count(*) = 1
                                     then (select m.display_name from platform.memberships m
                                            where m.org_id = v.org_id and m.user_id = min(g.user_id::text)::uuid) end,
                   'total',   count(*),
                   'opened',  count(*) filter (where g.used_at is not null),
                   'expired', count(*) filter (where g.used_at is null and g.expires_at is not null and g.expires_at <= v_now),
                   'pending', count(*) filter (where g.used_at is null and (g.expires_at is null or g.expires_at > v_now))
                 ) as j
            from kollex.pack_grants g
           where g.org_id = v.org_id and g.reason = 'admin'
           group by g.granted_by, g.created_at, g.expires_at
           order by g.created_at desc
           limit 50
        ) b
    ), '[]'::jsonb),

    'card_gifts', coalesce((
      select jsonb_agg(x.j order by x.at desc)
        from (
          select (a.details ->> 'at')::timestamptz as at,
                 jsonb_build_object(
                   'created_at', (a.details ->> 'at')::timestamptz,
                   'admin_name', (select m.display_name from platform.memberships m
                                   where m.org_id = v.org_id and m.user_id = a.actor_id),
                   'user_name', (select m.display_name from platform.memberships m
                                  where m.org_id = v.org_id and m.user_id = (a.details ->> 'user_id')::uuid),
                   'card', (select jsonb_build_object('id', c.id, 'number', c.number, 'name', c.name, 'rarity_id', c.rarity_id)
                              from kollex.cards c where c.id = (a.details ->> 'card_id')::uuid)
                 ) as j
            from platform.audit_log a
           where a.org_id = v.org_id and a.action = 'kollex_give_card'
           order by (a.details ->> 'at')::timestamptz desc
           limit 50
        ) x
    ), '[]'::jsonb)
  );
end
$$;

comment on function kollex.get_admin_gifts() is
  'Écran « Cadeaux » de l''admin : membres, cartes tirables, envois de paquets et cartes offertes.';

-- -----------------------------------------------------------------------------
-- 5. Tickets d'or
-- -----------------------------------------------------------------------------
create function kollex_private.admin_gold_ticket_json(t kollex.gold_tickets)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with w as (select * from kollex.gold_ticket_wins where ticket_id = t.id)
  select jsonb_build_object(
    'id', t.id, 'name', t.name, 'description', t.description, 'image_path', t.image_path,
    'stock', t.stock,
    'won', (select count(*) from w),
    'remaining', greatest(t.stock - (select count(*) from w), 0),
    'claimed', (select count(*) from w where status = 'claimed'),
    'delivered', (select count(*) from w where status = 'delivered'),
    'starts_at', t.starts_at, 'ends_at', t.ends_at,
    'status', case when t.status = 'ended' or t.ends_at <= kollex_private.now() then 'ended'
                   when t.starts_at > kollex_private.now() then 'upcoming'
                   else 'active' end,
    'created_at', t.created_at
  )
$$;

comment on function kollex_private.admin_gold_ticket_json(kollex.gold_tickets) is
  'Résumé d''un ticket d''or pour l''admin (stock, gagnés, statut). Interne.';

create function kollex.create_gold_ticket(p_name text, p_description text, p_image_path text, p_stock integer,
  p_starts_at timestamptz, p_ends_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v     platform.memberships := kollex_private.me_admin();
  v_now timestamptz := kollex_private.now();
  v_id  uuid;
begin
  if coalesce(btrim(p_name), '') = '' then
    raise exception 'Donnez un nom au lot.';
  end if;
  if length(btrim(p_name)) > 80 then
    raise exception 'Le nom du lot ne doit pas dépasser 80 caractères.';
  end if;
  if length(coalesce(p_description, '')) > 500 then
    raise exception 'La description ne doit pas dépasser 500 caractères.';
  end if;
  if p_stock is null or p_stock < 1 then
    raise exception 'Le stock doit être d''au moins 1.';
  end if;
  if p_ends_at is null or p_ends_at <= coalesce(p_starts_at, v_now) or p_ends_at <= v_now then
    raise exception 'La date de fin doit être après la date de début et dans le futur.';
  end if;
  -- Image : dans le dossier du CSE uniquement (jamais l'image d'un autre CSE).
  if p_image_path is not null
     and (p_image_path not like v.org_id::text || '/%' or p_image_path like '%..%') then
    raise exception 'Image invalide.';
  end if;
  insert into kollex.gold_tickets (org_id, name, description, image_path, stock, starts_at, ends_at, created_by, created_at)
  values (v.org_id, btrim(p_name), nullif(btrim(p_description), ''), p_image_path, p_stock,
          coalesce(p_starts_at, v_now), p_ends_at, v.user_id, v_now)
  returning id into v_id;
  perform platform_private.audit(v.org_id, 'kollex_create_gold_ticket',
    jsonb_build_object('ticket_id', v_id, 'name', btrim(p_name), 'stock', p_stock, 'starts_at', p_starts_at, 'ends_at', p_ends_at));
  return jsonb_build_object('ticket_id', v_id);
end
$$;

comment on function kollex.create_gold_ticket(text, text, text, integer, timestamptz, timestamptz) is
  'Crée un ticket d''or (lot réel) dans le CSE (admin ; journalisé).';

create function kollex.extend_gold_ticket(p_ticket_id uuid, p_new_end timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v platform.memberships := kollex_private.me_admin();
  t kollex.gold_tickets;
begin
  select * into t from kollex.gold_tickets where id = p_ticket_id and org_id = v.org_id for update;
  if not found then
    raise exception 'Ticket d''or introuvable dans votre CSE.';
  end if;
  if p_new_end is null or p_new_end <= t.ends_at or p_new_end <= kollex_private.now() then
    raise exception 'La nouvelle date de fin doit être après l''actuelle et dans le futur.';
  end if;
  update kollex.gold_tickets set ends_at = p_new_end, status = 'active', end_notified_at = null where id = t.id;
  perform platform_private.audit(v.org_id, 'kollex_extend_gold_ticket',
    jsonb_build_object('ticket_id', t.id, 'old_end', t.ends_at, 'new_end', p_new_end));
  return jsonb_build_object('ticket_id', t.id, 'ends_at', p_new_end);
end
$$;

comment on function kollex.extend_gold_ticket(uuid, timestamptz) is 'Prolonge un ticket d''or du CSE (admin ; journalisé).';

create function kollex.get_admin_gold_tickets()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v platform.memberships := kollex_private.me_admin();
begin
  return coalesce((
    select jsonb_agg(kollex_private.admin_gold_ticket_json(t) order by t.ends_at desc, t.created_at desc)
      from kollex.gold_tickets t
     where t.org_id = v.org_id
  ), '[]'::jsonb);
end
$$;

comment on function kollex.get_admin_gold_tickets() is 'Tickets d''or du CSE (admin).';

create function kollex.get_admin_gold_ticket(p_ticket_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v platform.memberships := kollex_private.me_admin();
  t kollex.gold_tickets;
begin
  select * into t from kollex.gold_tickets where id = p_ticket_id and org_id = v.org_id;
  if not found then
    raise exception 'Ticket d''or introuvable dans votre CSE.';
  end if;
  return kollex_private.admin_gold_ticket_json(t) || jsonb_build_object(
    'winners', coalesce((
      select jsonb_agg(jsonb_build_object(
               'win_id', w.id,
               'user_id', w.user_id,
               'user_name', (select m.display_name from platform.memberships m
                              where m.org_id = v.org_id and m.user_id = w.user_id),
               'status', w.status,
               'won_at', w.created_at,
               'claimed_at', w.claimed_at,
               'delivered_at', w.delivered_at)
             order by w.created_at desc)
        from kollex.gold_ticket_wins w
       where w.ticket_id = t.id and w.org_id = v.org_id
    ), '[]'::jsonb));
end
$$;

comment on function kollex.get_admin_gold_ticket(uuid) is 'Détail d''un ticket d''or du CSE et de ses gagnants (admin).';

create function kollex.mark_gold_delivered(p_win_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v platform.memberships := kollex_private.me_admin();
  w kollex.gold_ticket_wins;
begin
  select * into w from kollex.gold_ticket_wins where id = p_win_id and org_id = v.org_id for update;
  if not found then
    raise exception 'Gain introuvable dans votre CSE.';
  end if;
  perform kollex_private.target_member(v.org_id, w.user_id);
  if w.status = 'delivered' then
    raise exception 'Ce lot a déjà été remis.';
  end if;
  update kollex.gold_ticket_wins
     set status = 'delivered', delivered_at = kollex_private.now(), claimed_at = coalesce(claimed_at, kollex_private.now())
   where id = w.id;
  perform kollex_private.notify(w.org_id, w.user_id, 'gold_ticket_delivered',
    jsonb_build_object('win_id', w.id, 'ticket_id', w.ticket_id,
                       'name', (select name from kollex.gold_tickets where id = w.ticket_id)));
  perform platform_private.audit(v.org_id, 'kollex_mark_gold_delivered', jsonb_build_object('win_id', w.id, 'user_id', w.user_id));
  return jsonb_build_object('win_id', w.id, 'status', 'delivered');
end
$$;

comment on function kollex.mark_gold_delivered(uuid) is 'Marque un lot comme remis au gagnant, qui est prévenu (admin ; journalisé).';

create function kollex.claim_gold_ticket(p_win_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v platform.memberships := kollex_private.me_player();
  w kollex.gold_ticket_wins;
  a record;
begin
  select * into w from kollex.gold_ticket_wins where id = p_win_id and org_id = v.org_id for update;
  if not found or w.user_id is distinct from v.user_id then
    raise exception 'Ce gain ne vous appartient pas.';
  end if;
  if w.status <> 'won' then
    raise exception 'Ce gain a déjà été réclamé.';
  end if;
  update kollex.gold_ticket_wins set status = 'claimed', claimed_at = kollex_private.now() where id = w.id;
  for a in select m.user_id from platform.memberships m
            where m.org_id = w.org_id and m.role = 'admin' and m.user_id <> v.user_id loop
    perform kollex_private.notify(w.org_id, a.user_id, 'gold_ticket_claimed',
      jsonb_build_object('win_id', w.id, 'ticket_id', w.ticket_id, 'user_id', v.user_id, 'user_name', v.display_name));
  end loop;
  return jsonb_build_object('win_id', w.id, 'status', 'claimed');
end
$$;

comment on function kollex.claim_gold_ticket(uuid) is 'Le gagnant réclame son lot ; les admins du CSE sont prévenus.';

-- Fin des tickets d'or arrivés à échéance (tâche kollex_close_gold_tickets).
create function kollex_private.close_ended_gold_tickets()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  t           record;
  a           record;
  v_remaining bigint;
  n           int := 0;
begin
  for t in
    select * from kollex.gold_tickets
     where status = 'active' and ends_at <= kollex_private.now()
     for update
  loop
    v_remaining := t.stock - (select count(*) from kollex.gold_ticket_wins where ticket_id = t.id);
    update kollex.gold_tickets
       set status = 'ended',
           end_notified_at = case when v_remaining > 0 then kollex_private.now() else end_notified_at end
     where id = t.id;
    if v_remaining > 0 and t.end_notified_at is null then
      for a in select m.user_id from platform.memberships m where m.org_id = t.org_id and m.role = 'admin' loop
        perform kollex_private.notify(t.org_id, a.user_id, 'gold_ticket_ended',
          jsonb_build_object('ticket_id', t.id, 'name', t.name, 'remaining_stock', v_remaining));
      end loop;
    end if;
    n := n + 1;
  end loop;
  return n;
end
$$;

comment on function kollex_private.close_ended_gold_tickets() is
  'Clôt les tickets d''or échus ; prévient les admins s''il reste du stock. Tâche kollex_close_gold_tickets.';

select cron.schedule('kollex_close_gold_tickets', '*/15 * * * *', 'select kollex_private.close_ended_gold_tickets()');

-- Images des lots : admins du CSE et gagnant du lot seulement.
create function kollex_private.ticket_image_visible(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select platform_private.module_enabled('kollex')
     and (storage.foldername(p_name))[1] = platform_private.current_org_id()::text
     and (platform_private.is_org_admin()
          or exists (select 1 from kollex.gold_ticket_wins w
                       join kollex.gold_tickets t on t.id = w.ticket_id
                      where w.user_id = auth.uid() and t.org_id = w.org_id and t.image_path = p_name))
$$;

comment on function kollex_private.ticket_image_visible(text) is
  'Vrai si l''appelant peut voir cette image de ticket d''or : admin de son CSE, ou gagnant du lot. Aide RLS.';

drop policy kollex_tickets_or_select on storage.objects;

create policy kollex_tickets_or_select on storage.objects for select to authenticated
  using (bucket_id = 'kollex-tickets-or' and (select kollex_private.ticket_image_visible(name)));

create policy kollex_tickets_or_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'kollex-tickets-or'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.is_org_admin())
    and (select platform_private.module_enabled('kollex'))
  );

-- -----------------------------------------------------------------------------
-- 6. Badges du CSE
-- -----------------------------------------------------------------------------
create function kollex_private.validate_badge_condition(p_org uuid, p_condition jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_type  text := p_condition ->> 'type';
  v_value jsonb := p_condition -> 'value';
  v_n     numeric;
begin
  if p_condition is null or jsonb_typeof(p_condition) <> 'object' then
    raise exception 'Choisissez une condition pour ce badge automatique.';
  end if;
  case v_type
    when 'distinct_cards', 'trades_count', 'login_streak' then
      v_n := (v_value #>> '{}')::numeric;
      if v_n is null or v_n < 1 or v_n > 10000 or v_n <> trunc(v_n) then
        raise exception 'Indiquez un nombre entier d''au moins 1.';
      end if;
      return jsonb_build_object('type', v_type, 'value', v_n::int);
    when 'collection_percent' then
      v_n := (v_value #>> '{}')::numeric;
      if v_n is null or v_n < 1 or v_n > 100 or v_n <> trunc(v_n) then
        raise exception 'Indiquez un pourcentage entre 1 et 100.';
      end if;
      return jsonb_build_object('type', v_type, 'value', v_n::int);
    when 'rarity_count' then
      v_n := (v_value ->> 'count')::numeric;
      if not exists (select 1 from kollex.rarities where code = v_value ->> 'rarity') then
        raise exception 'Choisissez une rareté.';
      end if;
      if v_n is null or v_n < 1 or v_n > 10000 or v_n <> trunc(v_n) then
        raise exception 'Indiquez un nombre entier d''au moins 1.';
      end if;
      return jsonb_build_object('type', v_type, 'value', jsonb_build_object('rarity', v_value ->> 'rarity', 'count', v_n::int));
    when 'category_count' then
      v_n := (v_value ->> 'count')::numeric;
      if not exists (select 1 from kollex_private.drawable_cards_for(p_org) c where c.category = v_value ->> 'category') then
        raise exception 'Choisissez une catégorie de cartes de votre CSE.';
      end if;
      if v_n is null or v_n < 1 or v_n > 10000 or v_n <> trunc(v_n) then
        raise exception 'Indiquez un nombre entier d''au moins 1.';
      end if;
      return jsonb_build_object('type', v_type, 'value', jsonb_build_object('category', v_value ->> 'category', 'count', v_n::int));
    when 'owns_card' then
      if not exists (select 1 from kollex_private.drawable_cards_for(p_org) c where c.id::text = v_value #>> '{}') then
        raise exception 'Choisissez une carte tirable dans votre CSE.';
      end if;
      return jsonb_build_object('type', v_type, 'value', v_value #>> '{}');
    else
      raise exception 'Condition inconnue.';
  end case;
exception
  when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'Indiquez un nombre entier d''au moins 1.';
end
$$;

comment on function kollex_private.validate_badge_condition(uuid, jsonb) is
  'Vérifie et normalise la condition d''un badge automatique du CSE. Interne.';

create function kollex.create_org_badge(p_name text, p_icon text, p_description text, p_kind text,
  p_condition jsonb default null, p_is_secret boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v      platform.memberships := kollex_private.me_admin();
  v_name text := btrim(coalesce(p_name, ''));
  v_cond jsonb;
  v_id   uuid;
  v_now  timestamptz := kollex_private.now();
  m      record;
  n      int := 0;
begin
  if length(v_name) < 2 or length(v_name) > 40 then
    raise exception 'Le nom du badge doit faire entre 2 et 40 caractères.';
  end if;
  if coalesce(btrim(p_icon), '') = '' or length(p_icon) > 8 then
    raise exception 'Choisissez une icône.';
  end if;
  if length(coalesce(p_description, '')) > 200 then
    raise exception 'La description ne doit pas dépasser 200 caractères.';
  end if;
  if p_kind is null or p_kind not in ('manual', 'auto') then
    raise exception 'Type de badge inconnu.';
  end if;
  if exists (select 1 from kollex.badges where org_id = v.org_id and lower(name) = lower(v_name)) then
    raise exception 'Un badge porte déjà ce nom dans votre CSE.';
  end if;
  if p_kind = 'auto' then
    v_cond := kollex_private.validate_badge_condition(v.org_id, p_condition);
  end if;

  insert into kollex.badges (org_id, name, icon, description, kind, is_secret, condition, active, created_at)
  values (v.org_id, v_name, btrim(p_icon), nullif(btrim(p_description), ''), p_kind, coalesce(p_is_secret, false),
          v_cond, true, v_now)
  returning id into v_id;

  -- Badge automatique : attribué tout de suite à ceux qui remplissent déjà la condition.
  if p_kind = 'auto' then
    for m in select mb.user_id from platform.memberships mb where mb.org_id = v.org_id loop
      if kollex_private.badge_condition_met(m.user_id, v.org_id, v_cond, '{}'::jsonb) then
        insert into kollex.user_badges (org_id, user_id, badge_id, obtained_at) values (v.org_id, m.user_id, v_id, v_now)
        on conflict do nothing;
        perform kollex_private.notify(v.org_id, m.user_id, 'badge_awarded',
          jsonb_build_object('badge_id', v_id, 'name', v_name, 'icon', btrim(p_icon), 'is_secret', coalesce(p_is_secret, false)));
        n := n + 1;
      end if;
    end loop;
  end if;

  perform platform_private.audit(v.org_id, 'kollex_create_org_badge',
    jsonb_build_object('badge_id', v_id, 'name', v_name, 'kind', p_kind, 'is_secret', coalesce(p_is_secret, false),
                       'condition', v_cond, 'awarded', n));
  return jsonb_build_object('badge_id', v_id, 'awarded', n);
end
$$;

comment on function kollex.create_org_badge(text, text, text, text, jsonb, boolean) is
  'Crée un badge du CSE, manuel ou automatique (admin ; journalisé). Automatique : attribué tout de suite.';

create function kollex.set_badge_active(p_badge_id uuid, p_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v platform.memberships := kollex_private.me_admin();
  b kollex.badges;
begin
  select * into b from kollex.badges where id = p_badge_id and org_id = v.org_id for update;
  if not found then
    raise exception 'Badge introuvable dans votre CSE.';
  end if;
  if p_active is null then
    raise exception 'Réglage invalide.';
  end if;
  update kollex.badges set active = p_active where id = b.id;
  perform platform_private.audit(v.org_id, 'kollex_set_badge_active',
    jsonb_build_object('badge_id', b.id, 'name', b.name, 'active', p_active));
  return jsonb_build_object('badge_id', b.id, 'active', p_active);
end
$$;

comment on function kollex.set_badge_active(uuid, boolean) is
  'Active ou désactive un badge du CSE (admin ; journalisé). Un badge désactivé reste chez ceux qui l''ont.';

create function kollex.award_badge(p_user uuid, p_badge_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v platform.memberships := kollex_private.me_admin();
  t platform.memberships := kollex_private.target_member(v.org_id, p_user);
  b kollex.badges;
begin
  select * into b from kollex.badges where id = p_badge_id;
  if not found or b.kind <> 'manual' or not b.active or (b.org_id is not null and b.org_id <> v.org_id) then
    raise exception 'Ce badge ne peut pas être attribué à la main.';
  end if;
  if exists (select 1 from kollex.user_badges where org_id = v.org_id and user_id = t.user_id and badge_id = b.id) then
    raise exception 'Ce joueur a déjà ce badge.';
  end if;
  insert into kollex.user_badges (org_id, user_id, badge_id, obtained_at)
  values (v.org_id, t.user_id, b.id, kollex_private.now());
  perform kollex_private.notify(v.org_id, t.user_id, 'badge_awarded',
    jsonb_build_object('badge_id', b.id, 'name', b.name, 'icon', b.icon, 'is_secret', b.is_secret));
  perform platform_private.audit(v.org_id, 'kollex_award_badge', jsonb_build_object('user_id', t.user_id, 'badge_id', b.id));
  return jsonb_build_object('badge_id', b.id, 'user_id', t.user_id);
end
$$;

comment on function kollex.award_badge(uuid, uuid) is 'Attribue un badge manuel à un membre du CSE (admin ; journalisé).';

create function kollex.get_admin_badges()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v platform.memberships := kollex_private.me_admin();
begin
  return jsonb_build_object(
    'badges', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'name', b.name, 'icon', b.icon, 'description', b.description, 'kind', b.kind,
               'is_secret', b.is_secret, 'condition', b.condition, 'active', b.active,
               'scope', case when b.org_id is null then 'platform' else 'org' end,
               'holders', (select count(*) from kollex.user_badges ub where ub.badge_id = b.id and ub.org_id = v.org_id),
               'created_at', b.created_at)
             order by (b.org_id is null), b.created_at desc)
        from kollex.badges b
       where b.org_id = v.org_id or (b.org_id is null and b.active)
    ), '[]'::jsonb),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.user_id, 'display_name', m.display_name) order by lower(m.display_name))
        from platform.memberships m
       where m.org_id = v.org_id
    ), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(distinct c.category) from kollex_private.drawable_cards_for(v.org_id) c
    ), '[]'::jsonb),
    'cards', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'number', c.number, 'name', c.name, 'rarity_id', c.rarity_id)
                       order by (c.org_id is not null), c.number)
        from kollex_private.drawable_cards_for(v.org_id) c
    ), '[]'::jsonb)
  );
end
$$;

comment on function kollex.get_admin_badges() is 'Écran « Badges » de l''admin : badges, membres, catégories et cartes tirables.';

create function kollex.get_badge_holders(p_badge_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v platform.memberships := kollex_private.me_admin();
begin
  if not exists (select 1 from kollex.badges where id = p_badge_id and (org_id = v.org_id or org_id is null)) then
    raise exception 'Badge introuvable dans votre CSE.';
  end if;
  return coalesce((
    select jsonb_agg(ub.user_id order by ub.obtained_at)
      from kollex.user_badges ub
     where ub.badge_id = p_badge_id and ub.org_id = v.org_id
  ), '[]'::jsonb);
end
$$;

comment on function kollex.get_badge_holders(uuid) is 'Membres du CSE qui ont ce badge (admin).';

-- -----------------------------------------------------------------------------
-- 7. Barème des raretés (super-admin)
-- -----------------------------------------------------------------------------
create function kollex.platform_set_rarities(p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c        jsonb;
  k        text;
  v_before jsonb;
  v_after  jsonb;
begin
  if not coalesce(platform_private.is_platform_admin(), false) then
    raise exception 'Action réservée à l''Éditeur.' using errcode = 'insufficient_privilege';
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) = 0 then
    raise exception 'Aucune modification demandée.';
  end if;
  select jsonb_agg(to_jsonb(r) - 'created_at' order by r.id) into v_before from kollex.rarities r;

  for c in select * from jsonb_array_elements(p_changes) loop
    if not exists (select 1 from kollex.rarities where code = c ->> 'code') then
      raise exception 'Rareté inconnue : « % ».', c ->> 'code';
    end if;
    for k in select jsonb_object_keys(c) loop
      if k not in ('code', 'slot4_rate', 'slot5_rate', 'god_rate', 'points') then
        raise exception 'Champ non modifiable : « % » (taux slot4_rate, slot5_rate, god_rate ou points).', k;
      end if;
      if k <> 'code' and jsonb_typeof(c -> k) <> 'number' then
        raise exception 'La valeur de « % » doit être un nombre.', k;
      end if;
    end loop;
    if (c ? 'points') and ((c ->> 'points')::numeric < 0 or (c ->> 'points')::numeric <> trunc((c ->> 'points')::numeric)) then
      raise exception 'Les points doivent être un entier positif ou nul.';
    end if;
    update kollex.rarities
       set slot4_rate = coalesce((c ->> 'slot4_rate')::numeric, slot4_rate),
           slot5_rate = coalesce((c ->> 'slot5_rate')::numeric, slot5_rate),
           god_rate   = coalesce((c ->> 'god_rate')::numeric, god_rate),
           points     = coalesce((c ->> 'points')::int, points)
     where code = c ->> 'code';
  end loop;

  -- Totaux à 100 % vérifiés maintenant (et non à la fin de la transaction) : message clair.
  set constraints kollex.rarities_rates_total immediate;

  select jsonb_agg(to_jsonb(r) - 'created_at' order by r.id) into v_after from kollex.rarities r;
  perform platform_private.audit(null, 'kollex_set_rarities',
    jsonb_build_object('before', v_before, 'after', v_after, 'changes', p_changes));
  return v_after;
end
$$;

comment on function kollex.platform_set_rarities(jsonb) is
  'Modifie les taux de tirage et les points des raretés (super-admin ; journalisé). Totaux à 100 % vérifiés.';

-- -----------------------------------------------------------------------------
-- 8. Droits
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema kollex, kollex_private from public, anon, authenticated, service_role;

grant execute on function
  kollex_private.in_my_org(uuid),
  kollex_private.is_admin_of(uuid),
  kollex_private.is_mine(uuid, uuid),
  kollex_private.can_play(),
  kollex_private.is_my_pack(uuid),
  kollex_private.won_ticket(uuid),
  kollex_private.has_badge(uuid),
  kollex_private.ticket_image_visible(text)
to authenticated;

grant execute on function
  -- K2a
  kollex.record_login(),
  kollex.open_pack(uuid),
  kollex.get_pack(uuid),
  kollex.get_today(),
  kollex.redeem_tokens(),
  kollex.get_settings(),
  -- K2b
  kollex.create_trade(uuid, uuid),
  kollex.respond_trade(uuid, boolean),
  kollex.cancel_trade(uuid),
  kollex.get_trades(),
  kollex.get_trade_status(),
  kollex.get_trade_options(uuid, uuid),
  kollex.get_locked_cards(uuid),
  kollex.miracle_offer(),
  kollex.miracle_pick(uuid),
  -- K2c
  kollex.get_collection(uuid),
  kollex.get_leaderboard(),
  kollex.get_monthly_leaderboard(),
  kollex.get_presence(uuid),
  kollex.get_cse_activity(integer),
  kollex.mark_notifications_read(uuid[]),
  kollex.mark_badge_seen(uuid),
  kollex.secret_badges_remaining(),
  kollex.submit_feedback(text, text, text, text),
  -- K2d
  kollex.launch_game(),
  kollex.update_settings(jsonb),
  kollex.set_card_exclusion(uuid, boolean),
  kollex.give_card(uuid, uuid),
  kollex.grant_pack(uuid, timestamptz),
  kollex.get_admin_gifts(),
  kollex.create_gold_ticket(text, text, text, integer, timestamptz, timestamptz),
  kollex.extend_gold_ticket(uuid, timestamptz),
  kollex.get_admin_gold_tickets(),
  kollex.get_admin_gold_ticket(uuid),
  kollex.mark_gold_delivered(uuid),
  kollex.claim_gold_ticket(uuid),
  kollex.create_org_badge(text, text, text, text, jsonb, boolean),
  kollex.set_badge_active(uuid, boolean),
  kollex.award_badge(uuid, uuid),
  kollex.get_admin_badges(),
  kollex.get_badge_holders(uuid),
  kollex.platform_set_rarities(jsonb)
to authenticated;
