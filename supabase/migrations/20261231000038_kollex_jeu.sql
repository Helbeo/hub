-- =============================================================================
-- HUB — KOLLEX K2a — Migration 38 : cœur du jeu (connexion du jour, quêtes, jetons,
-- tirage, ouverture du paquet, badges automatiques)
-- -----------------------------------------------------------------------------
-- Reprise des fonctions de Kollex (kollek-dev, schéma public) sur le socle du HUB.
-- Règles du jeu inchangées (cahier des charges v0.6) ; différences voulues :
--   • l'admin du CSE joue (décision du 13/12/2026) : plus de garde « joueur » ;
--   • qui appelle : platform_private.current_org_id() + module Kollex actif
--     (kollex_private.me()), sinon « Module indisponible. » ;
--   • données de jeu du membre (série de connexions) dans kollex.players ;
--   • réglages lus par kollex.get_settings() (jamais la chance du ticket d'or).
-- Plan : docs/phases/plan-k2.md. Vérifié par supabase/tests/91_kollex_jeu.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Heure du jeu et réglages (internes)
-- -----------------------------------------------------------------------------
-- Heure courante du jeu. En test seulement (connexion directe « postgres »), on peut
-- la figer : set local app.fake_now = '2026-11-18 23:30+01'. Par l'API, toujours now().
create function kollex_private.now()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when session_user = 'postgres' and nullif(current_setting('app.fake_now', true), '') is not null
      then current_setting('app.fake_now', true)::timestamptz
    else pg_catalog.now()
  end
$$;

comment on function kollex_private.now() is
  'Heure courante du jeu. Figeable en test par app.fake_now (connexion postgres uniquement).';

create function kollex_private.paris_today()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (kollex_private.now() at time zone 'Europe/Paris')::date
$$;

comment on function kollex_private.paris_today() is 'Jour de jeu courant (date à Paris).';

create function kollex_private.paris_week_start()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select date_trunc('week', kollex_private.paris_today())::date
$$;

comment on function kollex_private.paris_week_start() is 'Lundi de la semaine en cours, à Paris.';

create function kollex_private.next_paris_midnight()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select ((kollex_private.paris_today() + 1)::timestamp at time zone 'Europe/Paris')
$$;

comment on function kollex_private.next_paris_midnight() is 'Prochain minuit, heure de Paris (nouveau paquet, nouvelles quêtes).';

create function kollex_private.config_num(p_key text)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v numeric;
begin
  select (value #>> '{}')::numeric into v from kollex_private.game_config where key = p_key;
  if v is null then
    raise exception 'Réglage manquant dans game_config : %', p_key;
  end if;
  return v;
end
$$;

comment on function kollex_private.config_num(text) is 'Valeur numérique d''un réglage du jeu. Interne.';

-- -----------------------------------------------------------------------------
-- 2. Qui joue
-- -----------------------------------------------------------------------------
-- Membre d'un CSE où Kollex est actif (admin compris). Renvoie sa ligne de membre.
create function kollex_private.me()
returns platform.memberships
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v platform.memberships;
begin
  if auth.uid() is null then
    raise exception 'Connectez-vous pour jouer.' using errcode = 'insufficient_privilege';
  end if;
  select * into v from platform.memberships where user_id = auth.uid();
  if not found or not platform_private.module_enabled('kollex') then
    raise exception 'Module indisponible.' using errcode = 'insufficient_privilege';
  end if;
  return v;
end
$$;

comment on function kollex_private.me() is
  'Membre appelant, si Kollex est actif dans son CSE ; sinon « Module indisponible. ». Interne.';

create function kollex_private.is_launched(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.launched_at is not null and s.launched_at <= kollex_private.now()
                     from kollex.org_state s where s.org_id = p_org), false)
$$;

comment on function kollex_private.is_launched(uuid) is 'Vrai si le jeu est lancé dans ce CSE. Interne.';

-- Membre appelant, jeu lancé dans son CSE (pour jouer).
create function kollex_private.me_player()
returns platform.memberships
language plpgsql
security definer
set search_path = ''
as $$
declare v platform.memberships := kollex_private.me();
begin
  if not kollex_private.is_launched(v.org_id) then
    raise exception 'Le jeu n''est pas encore lancé dans votre CSE. Encore un peu de patience !';
  end if;
  -- Une action de jeu à la fois par joueur (paquets, jetons…).
  perform 1 from platform.memberships where user_id = v.user_id for update;
  return v;
end
$$;

comment on function kollex_private.me_player() is
  'Membre appelant, Kollex actif et jeu lancé ; verrouille sa ligne le temps de l''action. Interne.';

-- -----------------------------------------------------------------------------
-- 3. Notifications, quêtes, jetons
-- -----------------------------------------------------------------------------
create function kollex_private.notify(p_org uuid, p_user uuid, p_type text, p_payload jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into kollex.notifications (org_id, user_id, type, payload, created_at)
  values (p_org, p_user, p_type, coalesce(p_payload, '{}'), kollex_private.now())
$$;

comment on function kollex_private.notify(uuid, uuid, text, jsonb) is 'Crée une notification de jeu. Interne.';

-- Quêtes du jour exigées pour le jeton : « Réaliser un échange » seulement si les
-- échanges sont ouverts dans le CSE.
create function kollex_private.required_quests(p_org uuid)
returns setof kollex.quests
language sql
stable
security definer
set search_path = ''
as $$
  select q.*
    from kollex.quests q
   where q.active
     and (q.code <> 'trade'
          or coalesce((select s.trades_enabled from kollex.org_state s where s.org_id = p_org), true))
$$;

comment on function kollex_private.required_quests(uuid) is 'Quêtes du jour exigées dans ce CSE. Interne.';

create function kollex_private.complete_quest(p_org uuid, p_user uuid, p_code text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into kollex.quest_progress (org_id, user_id, quest_code, paris_day, done_at)
  select p_org, p_user, q.code, kollex_private.paris_today(), kollex_private.now()
    from kollex.quests q
   where q.code = p_code and q.active and kollex_private.is_launched(p_org)
  on conflict do nothing
$$;

comment on function kollex_private.complete_quest(uuid, uuid, text) is 'Note une quête du jour comme faite. Interne.';

-- Jeton du jour : 1 seul, et seulement si toutes les quêtes exigées sont faites.
create function kollex_private.award_daily_token(p_org uuid, p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := kollex_private.paris_today();
  v_total int;
  v_done  int;
  v_rows  int;
begin
  if not exists (select 1 from platform.memberships m where m.user_id = p_user and m.org_id = p_org)
     or not kollex_private.is_launched(p_org) then
    return false;
  end if;
  select count(*) into v_total from kollex_private.required_quests(p_org);
  select count(*) into v_done
    from kollex.quest_progress qp
    join kollex_private.required_quests(p_org) q on q.code = qp.quest_code
   where qp.user_id = p_user and qp.paris_day = v_today;
  if v_total = 0 or v_done < v_total then
    return false;
  end if;
  insert into kollex.token_ledger (org_id, user_id, delta, reason, paris_day, created_at)
  values (p_org, p_user, 1, 'daily_quests', v_today, kollex_private.now())
  on conflict (user_id, paris_day) where reason = 'daily_quests' do nothing;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    perform kollex_private.notify(p_org, p_user, 'token_awarded', '{}');
  end if;
  return v_rows > 0;
end
$$;

comment on function kollex_private.award_daily_token(uuid, uuid) is
  'Donne le jeton du jour si les quêtes exigées sont faites (une fois par jour). Interne.';

-- -----------------------------------------------------------------------------
-- 4. Badges automatiques et rareté complétée
-- -----------------------------------------------------------------------------
-- Cartes tirables pour un CSE : catalogue publié non exclu + cartes validées du CSE.
create function kollex_private.drawable_cards_for(p_org uuid)
returns setof kollex.cards
language sql
stable
security definer
set search_path = ''
as $$
  select c.*
    from kollex.cards c
   where (c.org_id is null
          and c.status = 'published'
          and not exists (select 1 from kollex.card_exclusions e where e.org_id = p_org and e.card_id = c.id))
      or (c.org_id = p_org and c.status = 'validated')
$$;

comment on function kollex_private.drawable_cards_for(uuid) is 'Cartes tirables dans ce CSE. Interne.';

create function kollex_private.badge_condition_met(p_user uuid, p_org uuid, p_condition jsonb, p_context jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_type  text  := p_condition ->> 'type';
  v_value jsonb := p_condition -> 'value';
  v_total bigint;
  v_n     bigint;
  v_hour  int;
begin
  case v_type
    when 'distinct_cards' then
      return (select count(distinct card_id) from kollex.card_instances where org_id = p_org and owner_id = p_user)
             >= (v_value #>> '{}')::int;

    when 'collection_percent' then
      select count(*) into v_total from kollex_private.drawable_cards_for(p_org);
      if v_total = 0 then return false; end if;
      select count(distinct ci.card_id) into v_n
        from kollex.card_instances ci
       where ci.org_id = p_org and ci.owner_id = p_user
         and ci.card_id in (select id from kollex_private.drawable_cards_for(p_org));
      return v_n * 100.0 / v_total >= (v_value #>> '{}')::numeric;

    when 'rarity_count' then
      return (select count(distinct ci.card_id)
                from kollex.card_instances ci
                join kollex.cards c on c.id = ci.card_id
                join kollex.rarities r on r.id = c.rarity_id
               where ci.org_id = p_org and ci.owner_id = p_user and r.code = v_value ->> 'rarity')
             >= (v_value ->> 'count')::int;

    when 'trades_count' then
      return (select count(*) from kollex.trades
               where org_id = p_org and status = 'accepted' and (from_user = p_user or to_user = p_user))
             >= (v_value #>> '{}')::int;

    when 'login_streak' then
      return coalesce((select streak_days from kollex.players where org_id = p_org and user_id = p_user), 0)
             >= (v_value #>> '{}')::int;

    when 'owns_card' then
      return exists (select 1 from kollex.card_instances
                      where org_id = p_org and owner_id = p_user and card_id = (v_value #>> '{}')::uuid);

    when 'category_count' then
      return (select count(distinct ci.card_id)
                from kollex.card_instances ci
                join kollex.cards c on c.id = ci.card_id
               where ci.org_id = p_org and ci.owner_id = p_user and c.category = v_value ->> 'category')
             >= (v_value ->> 'count')::int;

    when 'packs_opened' then
      return (select count(*) from kollex.pack_openings where org_id = p_org and user_id = p_user)
             >= (v_value #>> '{}')::int;

    when 'opened_weekend' then
      return p_context ->> 'event' = 'open_pack'
         and (p_context ->> 'paris_isodow')::int in (6, 7);

    when 'opened_night' then
      if p_context ->> 'event' is distinct from 'open_pack' then return false; end if;
      v_hour := (p_context ->> 'paris_hour')::int;
      return v_hour >= coalesce((v_value ->> 'from')::int, kollex_private.config_num('night_start_hour')::int)
         and v_hour <  coalesce((v_value ->> 'to')::int,   kollex_private.config_num('night_end_hour')::int);

    else
      return false; -- condition inconnue : jamais attribuée
  end case;
end
$$;

comment on function kollex_private.badge_condition_met(uuid, uuid, jsonb, jsonb) is
  'Vrai si la condition d''un badge automatique est remplie pour ce joueur. Interne.';

-- Attribue les badges automatiques (plateforme et CSE) dont la condition est remplie.
create function kollex_private.evaluate_badges(p_org uuid, p_user uuid, p_context jsonb default '{}'::jsonb)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  b     record;
  v_res uuid[] := '{}'::uuid[];
begin
  if not exists (select 1 from platform.memberships m where m.user_id = p_user and m.org_id = p_org) then
    return v_res;
  end if;
  for b in
    select * from kollex.badges bd
     where bd.active and bd.kind = 'auto'
       and (bd.org_id is null or bd.org_id = p_org)
       and not exists (select 1 from kollex.user_badges ub where ub.user_id = p_user and ub.badge_id = bd.id)
     order by bd.created_at, bd.id
  loop
    if kollex_private.badge_condition_met(p_user, p_org, b.condition, coalesce(p_context, '{}')) then
      insert into kollex.user_badges (org_id, user_id, badge_id, obtained_at)
      values (p_org, p_user, b.id, kollex_private.now())
      on conflict do nothing;
      perform kollex_private.notify(p_org, p_user, 'badge_awarded',
        jsonb_build_object('badge_id', b.id, 'name', b.name, 'icon', b.icon, 'is_secret', b.is_secret));
      v_res := v_res || b.id;
    end if;
  end loop;
  return v_res;
end
$$;

comment on function kollex_private.evaluate_badges(uuid, uuid, jsonb) is 'Attribue les badges automatiques mérités. Interne.';

-- Rareté complétée : toutes les cartes tirables d'une rareté possédées → points bonus
-- (une fois par rareté). Appelée à chaque arrivée d'une carte.
create function kollex_private.check_rarity_completion(p_org uuid, p_user uuid, p_rarity smallint, p_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_points  int := coalesce(kollex_private.config_num('rarity_complete_bonus_points'), 0)::int;
  v_live    boolean := p_at >= kollex_private.now() - interval '10 minutes';
  v_total   int;
  v_missing int;
  v_when    timestamptz;
  v_name    text;
  v_n       int;
begin
  if v_points <= 0 or p_rarity is null then return; end if;
  if exists (select 1 from kollex.bonus_points b
              where b.user_id = p_user and b.reason = 'rarity_completed' and b.rarity_id = p_rarity) then
    return;
  end if;
  if not exists (select 1 from platform.memberships m where m.user_id = p_user and m.org_id = p_org) then
    return;
  end if;

  select count(*) into v_total from kollex_private.drawable_cards_for(p_org) d where d.rarity_id = p_rarity;
  if v_total = 0 then return; end if;

  if v_live then
    select count(*) into v_missing
      from kollex_private.drawable_cards_for(p_org) d
     where d.rarity_id = p_rarity
       and not exists (select 1 from kollex.card_instances ci
                        where ci.org_id = p_org and ci.owner_id = p_user and ci.card_id = d.id);
    v_when := p_at;
  else
    select count(*) filter (where fa.card_id is null), max(fa.first_at) into v_missing, v_when
      from kollex_private.drawable_cards_for(p_org) d
      left join kollex.first_acquisitions fa on fa.user_id = p_user and fa.card_id = d.id
     where d.rarity_id = p_rarity;
  end if;
  if v_missing > 0 then return; end if;

  insert into kollex.bonus_points (org_id, user_id, points, reason, rarity_id, created_at)
  values (p_org, p_user, v_points, 'rarity_completed', p_rarity, coalesce(v_when, p_at))
  on conflict do nothing;
  get diagnostics v_n = row_count;

  if v_n > 0 and v_live then
    select r.name into v_name from kollex.rarities r where r.id = p_rarity;
    perform kollex_private.notify(p_org, p_user, 'rarity_completed',
      jsonb_build_object('rarity_id', p_rarity, 'rarity_name', v_name, 'points', v_points));
  end if;
end
$$;

comment on function kollex_private.check_rarity_completion(uuid, uuid, smallint, timestamptz) is
  'Points bonus quand un joueur possède toutes les cartes tirables d''une rareté (une fois). Interne.';

-- Arrivée d'une carte chez un joueur (paquet, pioche, cadeau, échange) : première
-- acquisition (classement du mois) et rareté complétée. Déclencheur repris de Kollex.
create function kollex_private.on_card_arrival()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_card   uuid;
  v_rarity smallint;
  v_at     timestamptz := coalesce(new.created_at, kollex_private.now());
begin
  if new.to_owner is null then return null; end if;
  select ci.card_id, c.rarity_id into v_card, v_rarity
    from kollex.card_instances ci
    join kollex.cards c on c.id = ci.card_id
   where ci.id = new.instance_id;
  if v_card is null then return null; end if;

  insert into kollex.first_acquisitions (org_id, user_id, card_id, first_at, reason)
  values (new.org_id, new.to_owner, v_card, v_at, new.reason)
  on conflict (user_id, card_id) do update
    set first_at = excluded.first_at, reason = excluded.reason
    where excluded.first_at < kollex.first_acquisitions.first_at;

  perform kollex_private.check_rarity_completion(new.org_id, new.to_owner, v_rarity, v_at);
  return null;
end
$$;

create trigger instance_history_card_arrival
  after insert on kollex.instance_history
  for each row execute function kollex_private.on_card_arrival();

-- -----------------------------------------------------------------------------
-- 5. Tirage
-- -----------------------------------------------------------------------------
-- Rareté d'un emplacement selon les taux (carte 4, carte 5, god pack).
create function kollex_private.draw_rarity(p_slot text)
returns smallint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_roll numeric := random() * 100;
  v_acc  numeric := 0;
  r      record;
  v_last smallint;
begin
  if p_slot not in ('slot4', 'slot5', 'god') then
    raise exception 'Emplacement inconnu : %', p_slot;
  end if;
  for r in
    select id, case p_slot when 'slot4' then slot4_rate when 'slot5' then slot5_rate else god_rate end as rate
      from kollex.rarities order by id
  loop
    if r.rate > 0 then
      v_acc := v_acc + r.rate;
      v_last := r.id;
      if v_roll < v_acc then
        return r.id;
      end if;
    end if;
  end loop;
  return v_last; -- arrondi éventuel
end
$$;

comment on function kollex_private.draw_rarity(text) is 'Tire la rareté d''un emplacement. Interne.';

-- Raretés des 5 cartes : 3 Communes, carte 4 et carte 5 tirées ; god pack : 5 tirages
-- « god » ; rattrapage : carte 5 au moins Épique.
create function kollex_private.draw_pack_rarities(p_god boolean, p_pity boolean)
returns smallint[]
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v smallint[];
  v_epic smallint := (select id from kollex.rarities where code = 'epic');
begin
  if p_god then
    return array[kollex_private.draw_rarity('god'), kollex_private.draw_rarity('god'), kollex_private.draw_rarity('god'),
                 kollex_private.draw_rarity('god'), kollex_private.draw_rarity('god')];
  end if;
  v := array[1, 1, 1, kollex_private.draw_rarity('slot4'), kollex_private.draw_rarity('slot5')]::smallint[];
  if p_pity and greatest(v[4], v[5]) < v_epic then
    v[5] := v_epic;
  end if;
  return v;
end
$$;

comment on function kollex_private.draw_pack_rarities(boolean, boolean) is 'Tire les raretés d''un paquet. Interne.';

-- Une carte tirable de la rareté demandée (ou la rareté inférieure la plus proche).
create function kollex_private.draw_card(p_org uuid, p_rarity smallint, out card_id uuid, out rarity_id smallint)
returns record
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare r smallint := p_rarity;
begin
  while r >= 1 loop
    select d.id into card_id
      from kollex_private.drawable_cards_for(p_org) d
     where d.rarity_id = r
     order by random()
     limit 1;
    if card_id is not null then
      rarity_id := r;
      return;
    end if;
    r := r - 1;
  end loop;
  raise exception 'Aucune carte disponible dans votre CSE.';
end
$$;

comment on function kollex_private.draw_card(uuid, smallint) is 'Tire une carte d''une rareté. Interne.';

-- Contenu d'un paquet ouvert (cartes, nouveautés, ticket d'or).
create function kollex_private.pack_summary(p_pack_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'pack_id', po.id,
    'kind', po.kind,
    'is_god', po.is_god,
    'opened_at', po.created_at,
    'paris_day', po.paris_day,
    'cards', coalesce((
      select jsonb_agg(
               case when pc.gold_ticket_id is not null then
                 jsonb_build_object(
                   'position', pc.position,
                   'gold_ticket', true,
                   'win_id', (select w.id from kollex.gold_ticket_wins w
                               where w.ticket_id = pc.gold_ticket_id and w.user_id = po.user_id),
                   'name', gt.name,
                   'description', gt.description,
                   'image_path', gt.image_path)
               else
                 jsonb_build_object(
                   'position', pc.position,
                   'card_id', c.id,
                   'instance_id', pc.instance_id,
                   'number', c.number,
                   'name', c.name,
                   'category', c.category,
                   'rarity_id', c.rarity_id,
                   'image_path', c.image_path,
                   'is_new',
                     not exists (
                       select 1
                         from kollex.instance_history h
                         join kollex.card_instances ci on ci.id = h.instance_id
                        where h.to_owner = po.user_id
                          and ci.card_id = pc.card_id
                          and h.created_at < po.created_at)
                     and not exists (
                       select 1 from kollex.pack_cards pc2
                        where pc2.pack_id = pc.pack_id and pc2.card_id = pc.card_id
                          and pc2.position < pc.position))
               end
               order by pc.position)
        from kollex.pack_cards pc
        left join kollex.cards c on c.id = pc.card_id
        left join kollex.gold_tickets gt on gt.id = pc.gold_ticket_id
       where pc.pack_id = po.id), '[]'::jsonb)
  )
    from kollex.pack_openings po
   where po.id = p_pack_id
$$;

comment on function kollex_private.pack_summary(uuid) is 'Contenu d''un paquet ouvert. Interne.';

-- -----------------------------------------------------------------------------
-- 6. Fonctions appelées par l'API (schéma kollex)
-- -----------------------------------------------------------------------------
-- Connexion du jour : série de jours, quête « Se connecter », jeton, badges.
-- Jeu pas encore lancé : rien n'est noté.
create function kollex.record_login()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v        platform.memberships := kollex_private.me();
  v_today  date := kollex_private.paris_today();
  v_streak int;
  v_token  boolean;
  v_badges uuid[];
begin
  if not kollex_private.is_launched(v.org_id) then
    return jsonb_build_object(
      'role', v.role,
      'launched', false,
      'message', 'Le jeu n''est pas encore lancé dans votre CSE. Encore un peu de patience !');
  end if;

  insert into kollex.players as p (org_id, user_id, streak_days, last_login_day)
  values (v.org_id, v.user_id, 1, v_today)
  on conflict (user_id) do update
     set streak_days    = case
                            when p.last_login_day = v_today     then p.streak_days
                            when p.last_login_day = v_today - 1 then p.streak_days + 1
                            else 1
                          end,
         last_login_day = v_today
  returning p.streak_days into v_streak;

  perform kollex_private.complete_quest(v.org_id, v.user_id, 'login');
  v_token  := kollex_private.award_daily_token(v.org_id, v.user_id);
  v_badges := kollex_private.evaluate_badges(v.org_id, v.user_id, jsonb_build_object('event', 'login'));

  return jsonb_build_object(
    'role', v.role,
    'launched', true,
    'streak_days', v_streak,
    'token_awarded', v_token,
    'new_badges', to_jsonb(v_badges)
  );
end
$$;

comment on function kollex.record_login() is
  'Connexion du jour au jeu : série, quête « Se connecter », jeton du jour, badges.';

-- Ouvrir le paquet du jour (p_grant_id vide) ou un paquet bonus.
create function kollex.open_pack(p_grant_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v           platform.memberships := kollex_private.me_player();
  v_now       timestamptz := kollex_private.now();
  v_today     date := kollex_private.paris_today();
  v_paris     timestamp := v_now at time zone 'Europe/Paris';
  v_set       uuid;
  v_grant     kollex.pack_grants;
  v_pity      int;
  v_is_god    boolean;
  v_rar       smallint[];
  v_cards     uuid[] := array[null, null, null, null, null]::uuid[];
  v_card_rar  smallint[] := array[null, null, null, null, null]::smallint[];
  v_drawn     record;
  v_epic      smallint := (select id from kollex.rarities where code = 'epic');
  v_gold      kollex.gold_tickets;
  v_gold_id   uuid;
  v_gold_pos  int;
  v_remaining bigint;
  v_gold_rate numeric := kollex_private.config_num('gold_ticket_rate');
  t           record;
  v_pack_id   uuid;
  v_inst_id   uuid;
  v_win_id    uuid;
  v_result    jsonb := '[]'::jsonb;
  v_token     boolean;
  v_badges    uuid[];
begin
  -- Extension de base du CSE.
  select id into v_set from kollex.sets where org_id = v.org_id and is_base;
  if v_set is null then
    raise exception 'Aucune collection n''est encore disponible dans votre CSE.';
  end if;

  -- Droit d'ouvrir.
  if p_grant_id is null then
    if exists (select 1 from kollex.pack_openings
                where user_id = v.user_id and paris_day = v_today and kind = 'daily') then
      raise exception 'Vous avez déjà ouvert votre paquet du jour. Revenez demain !';
    end if;
  else
    select * into v_grant from kollex.pack_grants
     where id = p_grant_id and user_id = v.user_id and org_id = v.org_id
     for update;
    if not found or v_grant.used_at is not null
       or (v_grant.expires_at is not null and v_grant.expires_at <= v_now) then
      raise exception 'Ce paquet bonus n''est pas disponible.';
    end if;
  end if;

  -- Rattrapage (compteur caché).
  insert into kollex_private.pity_counters (org_id, user_id, set_id) values (v.org_id, v.user_id, v_set)
  on conflict (user_id, set_id) do nothing;
  select packs_without_epic into v_pity from kollex_private.pity_counters
   where user_id = v.user_id and set_id = v_set for update;

  -- Raretés puis cartes.
  v_is_god := random() * 100 < kollex_private.config_num('god_pack_rate');
  v_rar := kollex_private.draw_pack_rarities(v_is_god, v_pity >= kollex_private.config_num('pity_threshold'));
  for i in 1..5 loop
    select * into v_drawn from kollex_private.draw_card(v.org_id, v_rar[i]);
    v_cards[i] := v_drawn.card_id;
    v_card_rar[i] := v_drawn.rarity_id;
  end loop;

  -- Ticket d'or : au plus un par paquet, à la place d'une des cartes 1 à 3.
  -- Chance fixe par paquet et par lot actif (gold_ticket_rate, en %), dans la limite du
  -- stock et de la période ; jamais deux fois le même lot pour un joueur.
  -- Verrouillage des lots du CSE (ordre fixe) : le stock n'est jamais dépassé.
  perform 1 from kollex.gold_tickets
   where org_id = v.org_id and status = 'active' and starts_at <= v_now and ends_at > v_now
   order by id
   for update;
  for t in
    select * from kollex.gold_tickets
     where org_id = v.org_id and status = 'active' and starts_at <= v_now and ends_at > v_now
     order by random()
  loop
    continue when exists (select 1 from kollex.gold_ticket_wins where ticket_id = t.id and user_id = v.user_id);
    v_remaining := t.stock - (select count(*) from kollex.gold_ticket_wins where ticket_id = t.id);
    continue when v_remaining <= 0;
    if random() * 100 < v_gold_rate then
      v_gold_id := t.id;
      exit;
    end if;
  end loop;
  if v_gold_id is not null then
    v_gold_pos := 1 + floor(random() * 3)::int;
    v_cards[v_gold_pos] := null;
    v_card_rar[v_gold_pos] := null;
  end if;

  -- Rattrapage : remis à 0 si Épique ou mieux dans le paquet.
  update kollex_private.pity_counters
     set packs_without_epic = case
           when exists (select 1 from unnest(v_card_rar) r where r >= v_epic) then 0
           else packs_without_epic + 1
         end
   where user_id = v.user_id and set_id = v_set;

  -- Écritures.
  insert into kollex.pack_openings (org_id, user_id, set_id, kind, is_god, paris_day, grant_id, created_at)
  values (v.org_id, v.user_id, v_set, case when p_grant_id is null then 'daily' else 'bonus' end,
          v_is_god, v_today, p_grant_id, v_now)
  returning id into v_pack_id;

  if p_grant_id is not null then
    update kollex.pack_grants set used_at = v_now, pack_id = v_pack_id where id = p_grant_id;
  end if;

  for i in 1..5 loop
    if i = v_gold_pos then
      insert into kollex.gold_ticket_wins (org_id, ticket_id, user_id, pack_id, created_at)
      values (v.org_id, v_gold_id, v.user_id, v_pack_id, v_now)
      returning id into v_win_id;
      insert into kollex.pack_cards (org_id, pack_id, position, gold_ticket_id, created_at)
      values (v.org_id, v_pack_id, i, v_gold_id, v_now);
      select * into v_gold from kollex.gold_tickets where id = v_gold_id;
      perform kollex_private.notify(v.org_id, v.user_id, 'gold_ticket_won',
        jsonb_build_object('win_id', v_win_id, 'ticket_id', v_gold_id, 'name', v_gold.name));
      v_result := v_result || jsonb_build_object('position', i, 'gold_ticket', true);
    else
      insert into kollex.card_instances (org_id, card_id, owner_id, origin, created_at)
      values (v.org_id, v_cards[i], v.user_id, 'pack', v_now)
      returning id into v_inst_id;
      insert into kollex.instance_history (org_id, instance_id, from_owner, to_owner, reason, created_at)
      values (v.org_id, v_inst_id, null, v.user_id, 'pack', v_now);
      insert into kollex.pack_cards (org_id, pack_id, position, card_id, instance_id, created_at)
      values (v.org_id, v_pack_id, i, v_cards[i], v_inst_id, v_now);
      v_result := v_result || (
        select jsonb_build_object('position', i, 'card_id', c.id, 'instance_id', v_inst_id,
                                  'number', c.number, 'name', c.name, 'category', c.category,
                                  'rarity_id', c.rarity_id, 'image_path', c.image_path)
          from kollex.cards c where c.id = v_cards[i]);
    end if;
  end loop;

  perform kollex_private.complete_quest(v.org_id, v.user_id, 'open_pack');
  v_token  := kollex_private.award_daily_token(v.org_id, v.user_id);
  v_badges := kollex_private.evaluate_badges(v.org_id, v.user_id, jsonb_build_object(
    'event', 'open_pack',
    'paris_hour', extract(hour from v_paris)::int,
    'paris_isodow', extract(isodow from v_paris)::int));

  return jsonb_build_object(
    'pack_id', v_pack_id,
    'kind', case when p_grant_id is null then 'daily' else 'bonus' end,
    'is_god', v_is_god,
    'cards', v_result,
    'gold_ticket', case when v_gold_id is null then null
                        else jsonb_build_object('win_id', v_win_id, 'ticket_id', v_gold_id,
                                                'name', v_gold.name, 'description', v_gold.description,
                                                'image_path', v_gold.image_path) end,
    'token_awarded', v_token,
    'new_badges', to_jsonb(v_badges)
  );
end
$$;

comment on function kollex.open_pack(uuid) is
  'Ouvre le paquet du jour (sans argument) ou un paquet bonus : tirage côté serveur, rattrapage caché, ticket d''or.';

-- Revoir un paquet que l'on a ouvert.
create function kollex.get_pack(p_pack_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v platform.memberships := kollex_private.me();
begin
  if not exists (select 1 from kollex.pack_openings
                  where id = p_pack_id and user_id = v.user_id and org_id = v.org_id) then
    raise exception 'Ce paquet est introuvable.';
  end if;
  return kollex_private.pack_summary(p_pack_id);
end
$$;

comment on function kollex.get_pack(uuid) is 'Contenu d''un paquet ouvert par l''appelant.';

-- Accueil du jeu : paquet du jour, paquets bonus, quêtes, jetons, pioche, badges à voir.
create function kollex.get_today()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v       platform.memberships := kollex_private.me();
  v_now   timestamptz := kollex_private.now();
  v_today date := kollex_private.paris_today();
  v_daily uuid;
  v_pick  record;
begin
  if not kollex_private.is_launched(v.org_id) then
    return jsonb_build_object('launched', false, 'server_now', v_now);
  end if;

  select id into v_daily from kollex.pack_openings
   where user_id = v.user_id and paris_day = v_today and kind = 'daily';

  select mp.pack_id, mp.created_at, c.id as card_id, c.number, c.name, c.rarity_id, c.image_path,
         m.display_name as from_name
    into v_pick
    from kollex.miracle_picks mp
    join kollex.cards c on c.id = mp.card_id
    left join kollex.pack_openings po on po.id = mp.pack_id
    left join platform.memberships m on m.user_id = po.user_id and m.org_id = po.org_id
   where mp.user_id = v.user_id and mp.paris_day = v_today;

  return jsonb_build_object(
    'launched', true,
    'server_now', v_now,
    'paris_day', v_today,
    'next_reset_at', kollex_private.next_paris_midnight(),
    'daily_pack', jsonb_build_object('opened', v_daily is not null, 'pack_id', v_daily),
    'bonus_packs', coalesce((
      select jsonb_agg(jsonb_build_object('grant_id', g.id, 'reason', g.reason, 'expires_at', g.expires_at)
                       order by g.expires_at nulls last, g.created_at)
        from kollex.pack_grants g
       where g.user_id = v.user_id and g.org_id = v.org_id and g.used_at is null
         and (g.expires_at is null or g.expires_at > v_now)), '[]'::jsonb),
    'quests', coalesce((
      select jsonb_agg(jsonb_build_object(
               'code', q.code, 'label', q.label,
               'done', exists (select 1 from kollex.quest_progress qp
                                where qp.user_id = v.user_id and qp.quest_code = q.code and qp.paris_day = v_today))
             order by case q.code when 'login' then 1 when 'open_pack' then 2 else 3 end, q.code)
        from kollex_private.required_quests(v.org_id) q), '[]'::jsonb),
    'tokens', jsonb_build_object(
      'balance', (select coalesce(sum(delta), 0) from kollex.token_ledger where user_id = v.user_id and org_id = v.org_id),
      'per_pack', kollex_private.config_num('tokens_per_pack')::int,
      'awarded_today', exists (select 1 from kollex.token_ledger
                                where user_id = v.user_id and paris_day = v_today and reason = 'daily_quests')),
    'miracle', jsonb_build_object(
      'done', v_pick.card_id is not null,
      'card', case when v_pick.card_id is null then null else jsonb_build_object(
                'card_id', v_pick.card_id, 'number', v_pick.number, 'name', v_pick.name,
                'rarity_id', v_pick.rarity_id, 'image_path', v_pick.image_path,
                'from_name', v_pick.from_name) end),
    'unseen_badges', coalesce((
      select jsonb_agg(jsonb_build_object('badge_id', b.id, 'name', b.name, 'icon', b.icon,
                                          'description', b.description, 'is_secret', b.is_secret,
                                          'obtained_at', ub.obtained_at)
                       order by ub.obtained_at)
        from kollex.user_badges ub
        join kollex.badges b on b.id = ub.badge_id
       where ub.user_id = v.user_id and ub.org_id = v.org_id and ub.seen_at is null), '[]'::jsonb)
  );
end
$$;

comment on function kollex.get_today() is
  'Accueil du jeu : paquet du jour, paquets bonus, quêtes, jetons, pioche miracle, nouveaux badges.';

-- Échanger 7 jetons contre un paquet bonus.
create function kollex.redeem_tokens()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v       platform.memberships := kollex_private.me_player();
  v_cost  int := kollex_private.config_num('tokens_per_pack')::int;
  v_bal   bigint;
  v_grant uuid;
begin
  select coalesce(sum(delta), 0) into v_bal from kollex.token_ledger where user_id = v.user_id and org_id = v.org_id;
  if v_bal < v_cost then
    raise exception 'Il vous faut % jetons pour un paquet bonus (vous en avez %).', v_cost, v_bal;
  end if;
  insert into kollex.token_ledger (org_id, user_id, delta, reason, paris_day, created_at)
  values (v.org_id, v.user_id, -v_cost, 'redeem_pack', kollex_private.paris_today(), kollex_private.now());
  insert into kollex.pack_grants (org_id, user_id, reason, created_at)
  values (v.org_id, v.user_id, 'tokens', kollex_private.now())
  returning id into v_grant;
  return jsonb_build_object('grant_id', v_grant, 'tokens_left', v_bal - v_cost);
end
$$;

comment on function kollex.redeem_tokens() is 'Échange les jetons (7) contre un paquet bonus.';

-- Réglages utiles aux écrans (jamais la chance du ticket d'or).
create function kollex.get_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v platform.memberships := kollex_private.me();
begin
  return jsonb_build_object(
    'tokens_per_pack',             kollex_private.config_num('tokens_per_pack')::int,
    'trade_ttl_hours',             kollex_private.config_num('trade_ttl_hours')::int,
    'miracle_offer_size',          kollex_private.config_num('miracle_offer_size')::int,
    'miracle_window_hours',        kollex_private.config_num('miracle_window_hours')::int,
    'miracle_bonus_points',        kollex_private.config_num('miracle_bonus_points')::int,
    'rarity_complete_bonus_points', kollex_private.config_num('rarity_complete_bonus_points')::int,
    'trades_enabled', coalesce((select s.trades_enabled from kollex.org_state s where s.org_id = v.org_id), true),
    'launched', kollex_private.is_launched(v.org_id));
end
$$;

comment on function kollex.get_settings() is
  'Réglages du jeu utiles aux écrans (jetons, échanges, pioche, bonus). Ni chance du ticket d''or, ni god pack, ni rattrapage.';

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
  kollex.get_settings()
to authenticated;
