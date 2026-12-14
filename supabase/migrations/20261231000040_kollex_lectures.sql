-- =============================================================================
-- HUB — KOLLEX K2c — Migration 40 : lectures et vie du joueur
-- -----------------------------------------------------------------------------
-- Reprise des fonctions de Kollex, règles inchangées (cahier des charges v0.6) :
--   • classeur d'un membre du CSE (get_collection) : cartes tirables + cartes possédées,
--     cartes manquantes sans nom ni image ;
--   • classements général et « Ce mois-ci » (points par rareté des cartes différentes
--     possédées + points bonus ; mois de Paris) ;
--   • présence (série de connexions), réservée à la personne et aux admins du CSE ;
--   • fil « Ça tire chez les collègues » (Rare et mieux, 7 jours, hors cadeaux) ;
--   • notifications marquées lues, badge marqué vu, nombre de badges secrets restants ;
--   • « Signaler » (bug, idée, modification), réservé aux admins du CSE, 20 par jour.
-- Différences voulues : l'admin du CSE joue (décision du 13/12/2026) : il a un
-- classeur et figure dans les classements. Les classements ne montrent que le CSE de
-- l'appelant (le super-admin n'y a pas de vue globale : il n'est pas membre).
-- Les notifications sont diffusées en temps réel (Realtime, comme dans Kollex).
-- Plan : docs/phases/plan-k2.md. Vérifié par supabase/tests/93_kollex_lectures.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Aide interne : admin du CSE (module actif)
-- -----------------------------------------------------------------------------
create function kollex_private.me_admin()
returns platform.memberships
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v platform.memberships := kollex_private.me();
begin
  if v.role <> 'admin' then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  return v;
end
$$;

comment on function kollex_private.me_admin() is
  'Admin appelant, si Kollex est actif dans son CSE ; sinon refus (42501). Interne.';

-- -----------------------------------------------------------------------------
-- 2. Classeur
-- -----------------------------------------------------------------------------
create function kollex.get_collection(p_user uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me     platform.memberships := kollex_private.me();
  v_target platform.memberships;
begin
  v_target := kollex_private.member_of(v_me.org_id, coalesce(p_user, v_me.user_id));
  -- Inconnu ou d'un autre CSE : même message (rien n'est révélé).
  if v_target.user_id is null then
    raise exception 'Ce joueur est introuvable.';
  end if;

  return (
    with owned as (
      select ci.card_id, count(*)::int as copies
        from kollex.card_instances ci
       where ci.org_id = v_me.org_id and ci.owner_id = v_target.user_id
       group by ci.card_id
    ),
    first_seen as (
      select ci.card_id, min(h.created_at) as first_at
        from kollex.instance_history h
        join kollex.card_instances ci on ci.id = h.instance_id
       where h.org_id = v_me.org_id and h.to_owner = v_target.user_id
       group by ci.card_id
    ),
    listed as (
      select c.* from kollex_private.drawable_cards_for(v_me.org_id) c
      union
      select c.* from kollex.cards c where c.id in (select card_id from owned)
    ),
    rows as (
      select l.id, l.org_id, l.number, l.name, l.category, l.rarity_id, l.image_path,
             coalesce(o.copies, 0) as copies,
             coalesce(f.first_at, (select min(ci.created_at) from kollex.card_instances ci
                                    where ci.org_id = v_me.org_id and ci.owner_id = v_target.user_id
                                      and ci.card_id = l.id)) as first_at
        from listed l
        left join owned o on o.card_id = l.id
        left join first_seen f on f.card_id = l.id
    )
    select jsonb_build_object(
      'user', jsonb_build_object('id', v_target.user_id, 'display_name', v_target.display_name,
                                 'avatar_url', v_target.avatar_url, 'is_me', v_target.user_id = v_me.user_id),
      'owned_count', (select count(*) from rows where copies > 0),
      'total_count', (select count(*) from rows),
      'by_rarity', coalesce((
        select jsonb_agg(jsonb_build_object('rarity_id', r.id,
                 'owned', (select count(*) from rows x where x.rarity_id = r.id and x.copies > 0),
                 'total', (select count(*) from rows x where x.rarity_id = r.id))
               order by r.id)
          from kollex.rarities r), '[]'::jsonb),
      'cards', coalesce((
        select jsonb_agg(
                 case when x.copies > 0 then
                   jsonb_build_object('card_id', x.id, 'number', x.number, 'name', x.name,
                                      'category', x.category, 'rarity_id', x.rarity_id,
                                      'image_path', x.image_path, 'copies', x.copies,
                                      'first_obtained_at', x.first_at)
                 else
                   jsonb_build_object('card_id', x.id, 'number', x.number,
                                      'category', x.category, 'rarity_id', x.rarity_id, 'copies', 0)
                 end
                 order by (x.org_id is not null), x.number)
          from rows x), '[]'::jsonb)
    )
  );
end
$$;

comment on function kollex.get_collection(uuid) is
  'Classeur d''un membre du CSE (par défaut : le mien). Cartes manquantes sans nom ni image.';

-- -----------------------------------------------------------------------------
-- 3. Classements (membres du CSE de l'appelant)
-- -----------------------------------------------------------------------------
create function kollex.get_leaderboard()
returns table (org_id uuid, user_id uuid, display_name text, avatar_url text, distinct_cards integer,
               card_points integer, bonus_points integer, score integer, rank integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_org uuid := (kollex_private.me()).org_id;
begin
  return query
  with players as (
    select m.user_id, m.org_id, m.display_name, m.avatar_url
      from platform.memberships m
     where m.org_id = v_org
  ),
  owned as (
    select distinct ci.owner_id, ci.card_id
      from kollex.card_instances ci
     where ci.org_id = v_org
  ),
  card_points as (
    select o.owner_id, count(*) as distinct_cards, sum(r.points) as points
      from owned o
      join kollex.cards c on c.id = o.card_id
      join kollex.rarities r on r.id = c.rarity_id
     group by o.owner_id
  ),
  bonus as (
    select b.user_id, sum(b.points) as points
      from kollex.bonus_points b
     where b.org_id = v_org
     group by b.user_id
  )
  select pl.org_id, pl.user_id, pl.display_name, pl.avatar_url,
         coalesce(cp.distinct_cards, 0)::integer,
         coalesce(cp.points, 0)::integer,
         coalesce(b.points, 0)::integer,
         (coalesce(cp.points, 0) + coalesce(b.points, 0))::integer,
         (rank() over (order by coalesce(cp.points, 0) + coalesce(b.points, 0) desc))::integer
    from players pl
    left join card_points cp on cp.owner_id = pl.user_id
    left join bonus b        on b.user_id = pl.user_id
   order by 9, pl.display_name;
end
$$;

comment on function kollex.get_leaderboard() is
  'Classement général du CSE : points des cartes différentes possédées + points bonus.';

create function kollex.get_monthly_leaderboard()
returns table (org_id uuid, user_id uuid, display_name text, avatar_url text, distinct_cards integer,
               card_points integer, bonus_points integer, score integer, rank integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org   uuid := (kollex_private.me()).org_id;
  v_local timestamp := date_trunc('month', kollex_private.now() at time zone 'Europe/Paris');
  v_start timestamptz := v_local at time zone 'Europe/Paris';
  v_end   timestamptz := (v_local + interval '1 month') at time zone 'Europe/Paris';
begin
  return query
  with players as (
    select m.user_id, m.org_id, m.display_name, m.avatar_url
      from platform.memberships m
     where m.org_id = v_org
  ),
  firsts as (
    select fa.user_id, count(*) as new_cards, sum(r.points) as points
      from kollex.first_acquisitions fa
      join kollex.cards c on c.id = fa.card_id
      join kollex.rarities r on r.id = c.rarity_id
     where fa.org_id = v_org and fa.first_at >= v_start and fa.first_at < v_end
     group by fa.user_id
  ),
  bonus as (
    select bp.user_id, sum(bp.points) as points
      from kollex.bonus_points bp
     where bp.org_id = v_org and bp.created_at >= v_start and bp.created_at < v_end
     group by bp.user_id
  )
  select pl.org_id, pl.user_id, pl.display_name, pl.avatar_url,
         coalesce(f.new_cards, 0)::integer,
         coalesce(f.points, 0)::integer,
         coalesce(b.points, 0)::integer,
         (coalesce(f.points, 0) + coalesce(b.points, 0))::integer,
         (rank() over (order by coalesce(f.points, 0) + coalesce(b.points, 0) desc))::integer
    from players pl
    left join firsts f on f.user_id = pl.user_id
    left join bonus b  on b.user_id = pl.user_id
   order by 9, pl.display_name;
end
$$;

comment on function kollex.get_monthly_leaderboard() is
  'Classement « Ce mois-ci » du CSE (mois de Paris) : premières obtentions du mois + bonus du mois.';

-- -----------------------------------------------------------------------------
-- 4. Présence
-- -----------------------------------------------------------------------------
create function kollex.get_presence(p_user uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me     platform.memberships := kollex_private.me();
  v_target platform.memberships;
  v_player kollex.players;
begin
  v_target := kollex_private.member_of(v_me.org_id, coalesce(p_user, v_me.user_id));
  if v_target.user_id is null
     or (v_target.user_id <> v_me.user_id and v_me.role <> 'admin') then
    raise exception 'Information réservée à la personne concernée et aux admins de son CSE.'
      using errcode = 'insufficient_privilege';
  end if;
  select * into v_player from kollex.players p where p.org_id = v_me.org_id and p.user_id = v_target.user_id;
  return jsonb_build_object('last_seen_at', v_target.last_seen_at,
                            'last_login_day', v_player.last_login_day,
                            'streak_days', coalesce(v_player.streak_days, 0));
end
$$;

comment on function kollex.get_presence(uuid) is
  'Dernière visite et série de connexions : la personne elle-même ou un admin de son CSE.';

-- -----------------------------------------------------------------------------
-- 5. Fil « Ça tire chez les collègues »
-- -----------------------------------------------------------------------------
create function kollex.get_cse_activity(p_limit integer default 8)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_me platform.memberships := kollex_private.me();
begin
  return (
    select coalesce(jsonb_agg(x order by (x ->> 'at') desc), '[]'::jsonb)
      from (
        select jsonb_build_object(
                 'user_id', m.user_id,
                 'display_name', m.display_name,
                 'is_me', m.user_id = v_me.user_id,
                 'card_id', c.id,
                 'number', c.number,
                 'name', c.name,
                 'image_path', c.image_path,
                 'rarity_id', c.rarity_id,
                 'reason', fa.reason,
                 'at', fa.first_at
               ) as x
          from kollex.first_acquisitions fa
          join platform.memberships m on m.user_id = fa.user_id and m.org_id = fa.org_id
          join kollex.cards c on c.id = fa.card_id
          join kollex.rarities r on r.id = c.rarity_id
         where fa.org_id = v_me.org_id
           and r.code in ('rare', 'epic', 'legendary')
           and fa.reason in ('pack', 'miracle', 'trade')
           and fa.first_at >= kollex_private.now() - interval '7 days'
         order by fa.first_at desc
         limit least(greatest(coalesce(p_limit, 8), 1), 20)
      ) t
  );
end
$$;

comment on function kollex.get_cse_activity(integer) is
  'Dernières trouvailles (Rare et mieux, 7 jours, hors cadeaux de l''admin) des membres du CSE.';

-- -----------------------------------------------------------------------------
-- 6. Notifications, badges vus, badges secrets restants
-- -----------------------------------------------------------------------------
create function kollex.mark_notifications_read(p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v platform.memberships := kollex_private.me();
  n int;
begin
  update kollex.notifications
     set read_at = kollex_private.now()
   where org_id = v.org_id and user_id = v.user_id
     and read_at is null
     and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end
$$;

comment on function kollex.mark_notifications_read(uuid[]) is
  'Marque mes notifications comme lues (toutes, ou celles de la liste). Renvoie le nombre marqué.';

create function kollex.mark_badge_seen(p_badge_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v      platform.memberships := kollex_private.me();
  v_seen timestamptz;
begin
  update kollex.user_badges
     set seen_at = coalesce(seen_at, kollex_private.now())
   where org_id = v.org_id and user_id = v.user_id and badge_id = p_badge_id
  returning seen_at into v_seen;
  if not found then
    raise exception 'Ce badge ne vous appartient pas.';
  end if;
  return jsonb_build_object('badge_id', p_badge_id, 'seen_at', v_seen);
end
$$;

comment on function kollex.mark_badge_seen(uuid) is 'Marque un de mes badges comme vu (une seule fois).';

create function kollex.secret_badges_remaining()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v platform.memberships := kollex_private.me();
begin
  return (
    select count(*)::int
      from kollex.badges b
     where b.active and b.is_secret
       and (b.org_id is null or b.org_id = v.org_id)
       and not exists (select 1 from kollex.user_badges ub
                        where ub.badge_id = b.id and ub.org_id = v.org_id and ub.user_id = v.user_id)
  );
end
$$;

comment on function kollex.secret_badges_remaining() is 'Nombre de badges secrets qu''il me reste à découvrir (« X à découvrir »).';

-- -----------------------------------------------------------------------------
-- 7. « Signaler » (admins du CSE)
-- -----------------------------------------------------------------------------
create function kollex.submit_feedback(p_kind text, p_message text, p_page text default null,
  p_user_agent text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v    platform.memberships := kollex_private.me_admin();
  v_id uuid;
begin
  if p_kind is null or p_kind not in ('bug', 'idea', 'change') then
    raise exception 'Choisis le type : bug, idée ou modification.';
  end if;
  if p_message is null or char_length(btrim(p_message)) < 3 then
    raise exception 'Écris quelques mots pour décrire ton signalement.';
  end if;
  if char_length(btrim(p_message)) > 4000 then
    raise exception 'Message trop long (4 000 caractères au plus).';
  end if;
  if (select count(*) from kollex.feedback f
       where f.org_id = v.org_id and f.author_id = v.user_id
         and f.created_at > kollex_private.now() - interval '1 day') >= 20 then
    raise exception 'Trop de signalements aujourd''hui : réessaie demain.';
  end if;

  insert into kollex.feedback (org_id, author_id, kind, message, page, user_agent, created_at)
  values (v.org_id, v.user_id, p_kind, btrim(p_message), left(nullif(btrim(p_page), ''), 500),
          left(nullif(btrim(p_user_agent), ''), 500), kollex_private.now())
  returning id into v_id;
  return v_id;
end
$$;

comment on function kollex.submit_feedback(text, text, text, text) is
  'Signalement d''un admin du CSE (bug, idée, modification) : 20 par jour au plus.';

-- -----------------------------------------------------------------------------
-- 8. Temps réel : les notifications sont diffusées (la RLS filtre le destinataire)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table kollex.notifications;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 9. Droits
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
  kollex.miracle_pick(uuid),
  kollex.get_collection(uuid),
  kollex.get_leaderboard(),
  kollex.get_monthly_leaderboard(),
  kollex.get_presence(uuid),
  kollex.get_cse_activity(integer),
  kollex.mark_notifications_read(uuid[]),
  kollex.mark_badge_seen(uuid),
  kollex.secret_badges_remaining(),
  kollex.submit_feedback(text, text, text, text)
to authenticated;
