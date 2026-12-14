-- =============================================================================
-- HUB — KOLLEX K1 — Migration 35 : schéma du module Kollex (jeu de cartes)
-- -----------------------------------------------------------------------------
-- Kollex devient un module du HUB comme PRONOS ou JARGO (décision de Lucas du
-- 13/12/2026). Aucune authentification, aucun CSE, aucun membre, aucune invitation
-- ni aucun journal propres à Kollex : tout vient du socle `platform`.
-- Correspondance avec la base de Kollex (kollek-dev, schéma public) et décisions :
-- docs/phases/plan-k1.md.
--
-- K1 ne crée que la STRUCTURE : tables, contraintes, déclencheurs de cohérence,
-- règles de lecture, données de référence et buckets. Les fonctions de jeu
-- (tirage, échanges, quêtes, pioche miracle, tickets d'or, administration) et les
-- tâches pg_cron arrivent en K2 ; le catalogue et ses images en K3.
--
-- Deux schémas :
--   • kollex (exposé par l'API) : lecture seule pour authenticated, sous RLS ;
--   • kollex_private (jamais exposé) : rattrapage caché (pity_counters), réglages
--     (game_config : aucun réglage lisible en direct, décision du 13/12), vue de
--     tirage, aides RLS et déclencheurs.
--
-- Double verrou (comme le socle) :
--   1. Droits SQL : anon n'a rien ; authenticated LIT les tables de kollex ;
--      aucune écriture directe pour personne (super-admin compris) ; service_role
--      n'a rien en direct ; aucun accès aux tables de kollex_private.
--   2. RLS : CSE de l'appelant ET module Kollex actif (non suspendu), avec les règles
--      de visibilité de Kollex (collection publique dans le CSE, paquets, jetons et
--      quêtes privés, admin : tout son CSE) ; super-admin : tout, sauf les
--      notifications des joueurs.
-- Départ d'un salarié (règle Kollex confirmée le 13/12) : ses cartes, paquets,
-- jetons, quêtes, badges et notifications sont supprimés (cascade depuis
-- platform.memberships) ; les traces partagées (historique, échanges, auteur d'une
-- carte ou d'un lot, gagnant d'un lot) gardent la ligne avec l'auteur effacé.
-- L'admin du CSE joue avec son propre compte (fin de « admin ne joue pas » :
-- pas de déclencheur require_player).
-- Vérifié par supabase/tests/90_kollex_schema.test.sql.
-- =============================================================================

-- `kollex` est déjà au catalogue des modules (migration 7).

-- -----------------------------------------------------------------------------
-- 1. Schémas
-- -----------------------------------------------------------------------------
create schema kollex;
comment on schema kollex is
  'Module Kollex : jeu de cartes à collectionner. Exposé par l''API ; GRANT explicites ; RLS sur toutes les tables.';

create schema kollex_private;
comment on schema kollex_private is
  'Rattrapage caché, réglages du jeu, vue de tirage, aides RLS et déclencheurs du module Kollex. Jamais exposé par l''API.';

grant usage on schema kollex to authenticated, service_role;
grant usage on schema kollex_private to authenticated;

alter default privileges for role postgres in schema kollex revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema kollex revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema kollex revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema kollex_private revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema kollex_private revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema kollex_private revoke execute on functions from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Données communes à tous les CSE : raretés, quêtes, réglages
-- -----------------------------------------------------------------------------
create table kollex.rarities (
  id                  smallint primary key check (id between 1 and 5),
  code                text not null unique,
  name                text not null,
  symbol              text not null,
  slot4_rate          numeric(6,3) not null default 0 check (slot4_rate between 0 and 100),
  slot5_rate          numeric(6,3) not null default 0 check (slot5_rate between 0 and 100),
  god_rate            numeric(6,3) not null default 0 check (god_rate between 0 and 100),
  points              integer not null check (points >= 0),
  tradable            boolean not null default true,
  weekly_trade_limit  integer check (weekly_trade_limit is null or weekly_trade_limit >= 0),
  min_after_exclusion integer not null default 0 check (min_after_exclusion >= 0),
  created_at          timestamptz not null default now()
);

comment on table kollex.rarities is
  'Les 5 raretés, leurs taux (carte 4, carte 5, god pack ; chaque colonne totalise 100 %), points et limites d''échange. '
  'Fixées par la plateforme ; écrites par migration ou fonction super-admin (K2).';

create table kollex.quests (
  code       text primary key,
  label      text not null,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

comment on table kollex.quests is 'Quêtes du jour (communes à tous les CSE).';

-- Réglages du jeu : aucun n'est lisible en direct (décision du 13/12/2026) ; les
-- écrans lisent ce qui leur faut par une fonction (K2). La chance du ticket d'or
-- reste cachée aux joueurs.
create table kollex_private.game_config (
  key         text primary key,
  value       jsonb not null,
  description text,
  created_at  timestamptz not null default now()
);

comment on table kollex_private.game_config is
  'Réglages du jeu (taux du god pack et du ticket d''or, seuils…). Aucun droit pour les rôles de l''API.';

-- -----------------------------------------------------------------------------
-- 3. État du jeu par CSE et par joueur (remplacent des colonnes de Kollex)
-- -----------------------------------------------------------------------------
-- Kollex : organizations.launched_at et organizations.settings.trades_enabled.
create table kollex.org_state (
  org_id         uuid primary key references platform.organizations (id) on delete cascade,
  launched_at    timestamptz,
  trades_enabled boolean not null default true,
  created_at     timestamptz not null default now()
);

comment on table kollex.org_state is
  'État du jeu d''un CSE : date de lancement (définitive une fois posée) et échanges ouverts ou non.';

-- Kollex : profiles.streak_days et profiles.last_login_day.
create table kollex.players (
  org_id         uuid not null,
  user_id        uuid not null,
  streak_days    integer not null default 0 check (streak_days >= 0),
  last_login_day date,
  created_at     timestamptz not null default now(),
  primary key (user_id),
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete cascade
);

create index players_org_idx on kollex.players (org_id);

comment on table kollex.players is
  'Données de jeu d''un membre (série de jours de connexion). Supprimée à son départ du CSE.';

-- -----------------------------------------------------------------------------
-- 4. Cartes, extension, exclusions, créations IA, crédits
-- -----------------------------------------------------------------------------
-- org_id vide = catalogue de la plateforme (numéro sans préfixe, publié ou retiré) ;
-- sinon carte créée par un CSE (numéro « CSE-… », jamais publiée : validée ou retirée).
create table kollex.cards (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid references platform.organizations (id) on delete cascade,
  number     text not null,
  name       text not null,
  category   text not null,
  hp         integer check (hp is null or hp >= 0),
  abilities  jsonb not null default '[]'::jsonb
             check (jsonb_typeof(abilities) = 'array' and jsonb_array_length(abilities) = 2),
  rarity_id  smallint not null references kollex.rarities (id),
  image_path text,
  status     text not null default 'draft' check (status in ('draft', 'validated', 'published', 'retired')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint cards_number_unique unique nulls not distinct (org_id, number),
  constraint cards_number_prefix check ((org_id is null and number not like 'CSE-%') or (org_id is not null and number like 'CSE-%')),
  constraint cards_org_not_published check (org_id is null or status <> 'published')
);

create index cards_org_id_idx on kollex.cards (org_id);
create index cards_rarity_status_idx on kollex.cards (rarity_id, status);
create index cards_created_by_idx on kollex.cards (created_by);

comment on table kollex.cards is
  'Cartes : catalogue de la plateforme (org_id vide) et cartes créées par un CSE (figées une fois validées).';

-- Extension du CSE (une seule « de base » par CSE en V1).
create table kollex.sets (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  name       text not null,
  status     text not null default 'active' check (status in ('draft', 'active', 'archived')),
  is_base    boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, org_id)
);

create unique index sets_one_base_per_org on kollex.sets (org_id) where is_base;

comment on table kollex.sets is 'Extension d''un CSE (V1 : une seule, de base).';

-- Cartes du catalogue exclues par un CSE (hors sujet pour son métier).
create table kollex.card_exclusions (
  org_id      uuid not null references platform.organizations (id) on delete cascade,
  card_id     uuid not null references kollex.cards (id) on delete cascade,
  excluded_by uuid,
  created_at  timestamptz not null default now(),
  primary key (org_id, card_id),
  foreign key (org_id, excluded_by) references platform.memberships (org_id, user_id) on delete set null (excluded_by)
);

create index card_exclusions_card_id_idx on kollex.card_exclusions (card_id);
create index card_exclusions_excluded_by_idx on kollex.card_exclusions (org_id, excluded_by);

comment on table kollex.card_exclusions is 'Cartes du catalogue exclues par un CSE (minimum par rareté contrôlé en K2).';

create table kollex.generations (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references platform.organizations (id) on delete cascade,
  card_id      uuid references kollex.cards (id) on delete set null,
  prompt       text,
  model        text,
  image_path   text,
  cost_credits integer not null default 0 check (cost_credits >= 0),
  created_by   uuid,
  created_at   timestamptz not null default now(),
  foreign key (org_id, created_by) references platform.memberships (org_id, user_id) on delete set null (created_by)
);

create index generations_org_id_idx on kollex.generations (org_id);
create index generations_card_id_idx on kollex.generations (card_id);
create index generations_created_by_idx on kollex.generations (org_id, created_by);

comment on table kollex.generations is 'Images générées par IA pour les cartes du CSE (admin).';

create table kollex.credit_ledger (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  delta      integer not null check (delta <> 0),
  reason     text not null,
  ref_id     uuid,
  created_at timestamptz not null default now()
);

create index credit_ledger_org_id_idx on kollex.credit_ledger (org_id);

comment on table kollex.credit_ledger is 'Crédits de génération IA du CSE (mouvements).';

-- -----------------------------------------------------------------------------
-- 5. Exemplaires, paquets, rattrapage, tickets d'or
-- -----------------------------------------------------------------------------
create table kollex.card_instances (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  card_id    uuid not null references kollex.cards (id),
  owner_id   uuid not null,
  origin     text not null check (origin in ('pack', 'miracle', 'admin')),
  locked     boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, org_id),
  foreign key (org_id, owner_id) references platform.memberships (org_id, user_id) on delete cascade
);

create index card_instances_card_id_idx on kollex.card_instances (card_id);
create index card_instances_org_owner_idx on kollex.card_instances (org_id, owner_id);
create index card_instances_owner_card_idx on kollex.card_instances (owner_id, card_id);

comment on table kollex.card_instances is
  'Exemplaires de cartes possédés (collection visible par tout le CSE). locked = engagé dans un échange.';

create table kollex.pack_grants (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  user_id    uuid not null,
  granted_by uuid,
  reason     text not null check (reason in ('admin', 'tokens')),
  expires_at timestamptz,
  used_at    timestamptz,
  pack_id    uuid,
  created_at timestamptz not null default now(),
  unique (id, org_id),
  check ((used_at is null) = (pack_id is null)),
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete cascade,
  foreign key (org_id, granted_by) references platform.memberships (org_id, user_id) on delete set null (granted_by)
);

create index pack_grants_org_id_idx on kollex.pack_grants (org_id);
create index pack_grants_unused_idx on kollex.pack_grants (user_id) where used_at is null;
create index pack_grants_granted_by_idx on kollex.pack_grants (org_id, granted_by);
create index pack_grants_pack_idx on kollex.pack_grants (pack_id, org_id);

comment on table kollex.pack_grants is 'Paquets bonus (offerts par l''admin ou gagnés avec 7 jetons).';

create table kollex.pack_openings (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  user_id    uuid not null,
  set_id     uuid not null,
  kind       text not null check (kind in ('daily', 'bonus')),
  is_god     boolean not null default false,
  paris_day  date not null,
  grant_id   uuid unique,
  created_at timestamptz not null default now(),
  unique (id, org_id),
  check ((kind = 'bonus') = (grant_id is not null)),
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete cascade,
  foreign key (set_id, org_id) references kollex.sets (id, org_id) on delete cascade,
  foreign key (grant_id, org_id) references kollex.pack_grants (id, org_id)
);

create unique index pack_openings_one_daily on kollex.pack_openings (user_id, paris_day) where kind = 'daily';
create index pack_openings_org_created_idx on kollex.pack_openings (org_id, created_at desc);
create index pack_openings_set_id_idx on kollex.pack_openings (set_id, org_id);

comment on table kollex.pack_openings is 'Paquets ouverts (un paquet du jour par joueur et par jour de Paris, plus les bonus).';

alter table kollex.pack_grants
  add foreign key (pack_id, org_id) references kollex.pack_openings (id, org_id) on delete cascade;

create table kollex.gold_tickets (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references platform.organizations (id) on delete cascade,
  name            text not null,
  description     text,
  image_path      text,
  stock           integer not null check (stock >= 0),
  starts_at       timestamptz not null default now(),
  ends_at         timestamptz not null,
  status          text not null default 'active' check (status in ('active', 'ended')),
  created_by      uuid,
  end_notified_at timestamptz,
  created_at      timestamptz not null default now(),
  unique (id, org_id),
  check (ends_at > starts_at),
  foreign key (org_id, created_by) references platform.memberships (org_id, user_id) on delete set null (created_by)
);

create index gold_tickets_org_active_idx on kollex.gold_tickets (org_id) where status = 'active';
create index gold_tickets_created_by_idx on kollex.gold_tickets (org_id, created_by);

comment on table kollex.gold_tickets is
  'Tickets d''or : lots réels créés par l''admin du CSE. Stock et chance jamais visibles des joueurs.';

-- Contenu d'un paquet : 5 positions, une carte (et son exemplaire) ou un ticket d'or.
create table kollex.pack_cards (
  org_id         uuid not null references platform.organizations (id) on delete cascade,
  pack_id        uuid not null,
  position       smallint not null check (position between 1 and 5),
  card_id        uuid references kollex.cards (id),
  instance_id    uuid,
  gold_ticket_id uuid,
  created_at     timestamptz not null default now(),
  primary key (pack_id, position),
  check ((gold_ticket_id is not null and card_id is null and instance_id is null)
      or (gold_ticket_id is null and card_id is not null)),
  foreign key (pack_id, org_id) references kollex.pack_openings (id, org_id) on delete cascade,
  foreign key (instance_id, org_id) references kollex.card_instances (id, org_id) on delete set null (instance_id),
  foreign key (gold_ticket_id, org_id) references kollex.gold_tickets (id, org_id)
);

create index pack_cards_org_id_idx on kollex.pack_cards (org_id);
create index pack_cards_card_id_idx on kollex.pack_cards (card_id);
create index pack_cards_instance_id_idx on kollex.pack_cards (instance_id, org_id);
create index pack_cards_gold_ticket_idx on kollex.pack_cards (gold_ticket_id, org_id) where gold_ticket_id is not null;

comment on table kollex.pack_cards is 'Les 5 cartes d''un paquet ouvert (ou un ticket d''or à la place d''une carte 1 à 3).';

create table kollex.gold_ticket_wins (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references platform.organizations (id) on delete cascade,
  ticket_id    uuid not null,
  user_id      uuid,
  pack_id      uuid,
  status       text not null default 'won' check (status in ('won', 'claimed', 'delivered')),
  claimed_at   timestamptz,
  delivered_at timestamptz,
  created_at   timestamptz not null default now(),
  unique (ticket_id, user_id),
  foreign key (ticket_id, org_id) references kollex.gold_tickets (id, org_id) on delete cascade,
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete set null (user_id),
  foreign key (pack_id, org_id) references kollex.pack_openings (id, org_id) on delete set null (pack_id)
);

create index gold_ticket_wins_org_id_idx on kollex.gold_ticket_wins (org_id);
create index gold_ticket_wins_user_id_idx on kollex.gold_ticket_wins (org_id, user_id);
create index gold_ticket_wins_pack_id_idx on kollex.gold_ticket_wins (pack_id, org_id);

comment on table kollex.gold_ticket_wins is
  'Lots gagnés (une fois par joueur et par lot). Le gain reste après le départ du gagnant (user_id effacé).';

-- Rattrapage caché : compteur de paquets sans Épique ou mieux. Personne ne le lit.
create table kollex_private.pity_counters (
  org_id             uuid not null references platform.organizations (id) on delete cascade,
  user_id            uuid not null,
  set_id             uuid not null,
  packs_without_epic integer not null default 0 check (packs_without_epic >= 0),
  created_at         timestamptz not null default now(),
  primary key (user_id, set_id),
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete cascade,
  foreign key (set_id, org_id) references kollex.sets (id, org_id) on delete cascade
);

create index pity_counters_org_user_idx on kollex_private.pity_counters (org_id, user_id);
create index pity_counters_set_id_idx on kollex_private.pity_counters (set_id, org_id);

comment on table kollex_private.pity_counters is
  'Rattrapage caché (paquets sans Épique ou mieux). Aucun droit pour les rôles de l''API.';

-- -----------------------------------------------------------------------------
-- 6. Pioche miracle, échanges, historique des exemplaires
-- -----------------------------------------------------------------------------
create table kollex.miracle_offers (
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  user_id    uuid not null,
  paris_day  date not null,
  pack_ids   uuid[] not null default '{}'::uuid[],
  created_at timestamptz not null default now(),
  primary key (user_id, paris_day),
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete cascade
);

create index miracle_offers_org_user_idx on kollex.miracle_offers (org_id, user_id);

comment on table kollex.miracle_offers is 'Les 10 paquets de collègues proposés à la pioche miracle du jour.';

create table kollex.miracle_picks (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references platform.organizations (id) on delete cascade,
  user_id     uuid not null,
  paris_day   date not null,
  pack_id     uuid,
  card_id     uuid not null references kollex.cards (id),
  instance_id uuid,
  created_at  timestamptz not null default now(),
  unique (user_id, paris_day),
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete cascade,
  foreign key (pack_id, org_id) references kollex.pack_openings (id, org_id) on delete set null (pack_id),
  foreign key (instance_id, org_id) references kollex.card_instances (id, org_id) on delete set null (instance_id)
);

create index miracle_picks_org_user_idx on kollex.miracle_picks (org_id, user_id);
create index miracle_picks_card_id_idx on kollex.miracle_picks (card_id);
create index miracle_picks_pack_id_idx on kollex.miracle_picks (pack_id, org_id);
create index miracle_picks_instance_id_idx on kollex.miracle_picks (instance_id, org_id);

comment on table kollex.miracle_picks is 'Pioche miracle du jour (une par joueur).';

create table kollex.trades (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references platform.organizations (id) on delete cascade,
  from_user          uuid,
  to_user            uuid,
  offered_instance   uuid,
  requested_instance uuid,
  rarity_id          smallint not null references kollex.rarities (id),
  status             text not null default 'pending'
                     check (status in ('pending', 'accepted', 'refused', 'cancelled', 'expired')),
  paris_day          date not null,
  expires_at         timestamptz not null,
  resolved_at        timestamptz,
  created_at         timestamptz not null default now(),
  unique (id, org_id),
  unique (from_user, paris_day),
  check (from_user <> to_user),
  check (offered_instance <> requested_instance),
  check ((status = 'pending') = (resolved_at is null)),
  foreign key (org_id, from_user) references platform.memberships (org_id, user_id) on delete set null (from_user),
  foreign key (org_id, to_user) references platform.memberships (org_id, user_id) on delete set null (to_user),
  foreign key (offered_instance, org_id) references kollex.card_instances (id, org_id) on delete set null (offered_instance),
  foreign key (requested_instance, org_id) references kollex.card_instances (id, org_id) on delete set null (requested_instance)
);

create index trades_org_id_idx on kollex.trades (org_id);
create index trades_from_user_idx on kollex.trades (org_id, from_user);
create index trades_to_user_idx on kollex.trades (org_id, to_user, status);
create index trades_offered_idx on kollex.trades (offered_instance, org_id);
create index trades_requested_idx on kollex.trades (requested_instance, org_id);
create index trades_pending_expiry_idx on kollex.trades (expires_at) where status = 'pending';
create index trades_rarity_idx on kollex.trades (rarity_id);

comment on table kollex.trades is
  'Échanges : 1 carte contre 1 de même rareté, une offre envoyée par jour, expiration après 48 h.';

create table kollex.instance_history (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references platform.organizations (id) on delete cascade,
  instance_id uuid not null,
  from_owner  uuid,
  to_owner    uuid,
  reason      text not null check (reason in ('pack', 'miracle', 'admin', 'trade')),
  trade_id    uuid,
  created_at  timestamptz not null default now(),
  foreign key (instance_id, org_id) references kollex.card_instances (id, org_id) on delete cascade,
  foreign key (org_id, from_owner) references platform.memberships (org_id, user_id) on delete set null (from_owner),
  foreign key (org_id, to_owner) references platform.memberships (org_id, user_id) on delete set null (to_owner),
  foreign key (trade_id, org_id) references kollex.trades (id, org_id) on delete set null (trade_id)
);

create index instance_history_instance_idx on kollex.instance_history (instance_id, org_id);
create index instance_history_from_idx on kollex.instance_history (org_id, from_owner);
create index instance_history_to_idx on kollex.instance_history (org_id, to_owner);
create index instance_history_trade_idx on kollex.instance_history (trade_id, org_id);

comment on table kollex.instance_history is 'Historique des propriétaires d''un exemplaire (arrivée, échanges).';

-- -----------------------------------------------------------------------------
-- 7. Quêtes, jetons, points bonus, premières acquisitions
-- -----------------------------------------------------------------------------
create table kollex.quest_progress (
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  user_id    uuid not null,
  quest_code text not null references kollex.quests (code),
  paris_day  date not null,
  done_at    timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, quest_code, paris_day),
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete cascade
);

create index quest_progress_org_user_idx on kollex.quest_progress (org_id, user_id);
create index quest_progress_quest_code_idx on kollex.quest_progress (quest_code);

comment on table kollex.quest_progress is 'Quêtes faites par jour de Paris.';

create table kollex.token_ledger (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  user_id    uuid not null,
  delta      integer not null check (delta <> 0),
  reason     text not null check (reason in ('daily_quests', 'redeem_pack')),
  paris_day  date not null,
  created_at timestamptz not null default now(),
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete cascade
);

create unique index token_ledger_one_daily on kollex.token_ledger (user_id, paris_day) where reason = 'daily_quests';
create index token_ledger_org_user_idx on kollex.token_ledger (org_id, user_id);

comment on table kollex.token_ledger is 'Jetons : +1 quand les 3 quêtes du jour sont faites, -7 pour un paquet.';

create table kollex.bonus_points (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  user_id    uuid not null,
  points     integer not null check (points <> 0),
  reason     text not null check (reason in ('miracle_picked', 'rarity_completed')),
  ref_id     uuid,
  rarity_id  smallint references kollex.rarities (id),
  created_at timestamptz not null default now(),
  check ((reason = 'rarity_completed') = (rarity_id is not null)),
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete cascade
);

create unique index bonus_points_rarity_once on kollex.bonus_points (user_id, rarity_id) where reason = 'rarity_completed';
create index bonus_points_org_user_idx on kollex.bonus_points (org_id, user_id);
create index bonus_points_rarity_idx on kollex.bonus_points (rarity_id);

comment on table kollex.bonus_points is 'Points bonus du classement (carte piochée par un collègue, rareté complétée).';

create table kollex.first_acquisitions (
  org_id   uuid not null references platform.organizations (id) on delete cascade,
  user_id  uuid not null,
  card_id  uuid not null references kollex.cards (id),
  first_at timestamptz not null,
  reason   text not null check (reason in ('pack', 'miracle', 'admin', 'trade')),
  primary key (user_id, card_id),
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete cascade
);

create index first_acquisitions_org_month_idx on kollex.first_acquisitions (org_id, first_at);
create index first_acquisitions_card_idx on kollex.first_acquisitions (card_id);

comment on table kollex.first_acquisitions is 'Première obtention de chaque carte par un joueur (classement du mois, badges).';

-- -----------------------------------------------------------------------------
-- 8. Badges, notifications, retours
-- -----------------------------------------------------------------------------
-- org_id vide = badge de la plateforme ; sinon badge créé par l'admin du CSE.
create table kollex.badges (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid references platform.organizations (id) on delete cascade,
  name        text not null,
  icon        text,
  description text,
  kind        text not null check (kind in ('auto', 'manual')),
  is_secret   boolean not null default false,
  condition   jsonb,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  check (kind = 'manual' or (condition is not null and condition ? 'type' and condition ? 'value'))
);

create index badges_org_id_idx on kollex.badges (org_id);

comment on table kollex.badges is
  'Badges de la plateforme (org_id vide, dont des secrets) et du CSE. Un badge secret n''est visible que de ceux qui l''ont.';

create table kollex.user_badges (
  org_id      uuid not null references platform.organizations (id) on delete cascade,
  user_id     uuid not null,
  badge_id    uuid not null references kollex.badges (id) on delete cascade,
  obtained_at timestamptz not null default now(),
  seen_at     timestamptz,
  created_at  timestamptz not null default now(),
  primary key (user_id, badge_id),
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete cascade
);

create index user_badges_org_user_idx on kollex.user_badges (org_id, user_id);
create index user_badges_badge_id_idx on kollex.user_badges (badge_id);

comment on table kollex.user_badges is 'Badges obtenus (définitivement), visibles par tout le CSE.';

create table kollex.notifications (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  user_id    uuid not null,
  type       text not null,
  payload    jsonb not null default '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz not null default now(),
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete cascade
);

create index notifications_org_user_idx on kollex.notifications (org_id, user_id);
create index notifications_user_idx on kollex.notifications (user_id, created_at desc);
create index notifications_unread_idx on kollex.notifications (user_id) where read_at is null;

comment on table kollex.notifications is 'Notifications du jeu, visibles de leur seul destinataire.';

create table kollex.feedback (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  author_id  uuid not null,
  kind       text not null check (kind in ('bug', 'idea', 'change')),
  message    text not null check (char_length(btrim(message)) between 3 and 4000),
  page       text check (page is null or char_length(page) <= 500),
  user_agent text check (user_agent is null or char_length(user_agent) <= 500),
  status     text not null default 'new' check (status in ('new', 'seen', 'done')),
  created_at timestamptz not null default now(),
  foreign key (org_id, author_id) references platform.memberships (org_id, user_id) on delete cascade
);

create index feedback_org_author_idx on kollex.feedback (org_id, author_id, created_at desc);

comment on table kollex.feedback is 'Retours des joueurs (bug, idée, changement).';

-- -----------------------------------------------------------------------------
-- 9. Déclencheurs de cohérence (repris de Kollex)
-- -----------------------------------------------------------------------------
-- Taux des raretés : chaque colonne totalise 100 % (contrôle en fin de transaction).
create function kollex_private.check_rarity_rates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s4 numeric; s5 numeric; sg numeric; n int;
begin
  select count(*), sum(slot4_rate), sum(slot5_rate), sum(god_rate)
    into n, s4, s5, sg
    from kollex.rarities;
  if n > 0 and (s4 <> 100 or s5 <> 100 or sg <> 100) then
    raise exception 'Les taux de rareté doivent totaliser 100 %% (carte 4 : %, carte 5 : %, god pack : %).', s4, s5, sg
      using errcode = 'check_violation';
  end if;
  return null;
end
$$;

create constraint trigger rarities_rates_total
  after insert or update or delete on kollex.rarities
  deferrable initially deferred
  for each row execute function kollex_private.check_rarity_rates();

-- Cartes : catalogue modifiable par un super-admin (ou le serveur) seulement ; une
-- carte ne change jamais de propriétaire ; carte d'un CSE figée une fois validée ;
-- cycle de vie brouillon → validée → retirée.
create function kollex_private.cards_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_client boolean := coalesce(auth.role(), '') in ('anon', 'authenticated');
begin
  if (tg_op = 'INSERT' and new.org_id is null) or (tg_op <> 'INSERT' and old.org_id is null) then
    if v_is_client and not platform_private.is_platform_admin() then
      raise exception 'Seul un super-admin peut modifier le catalogue.' using errcode = 'insufficient_privilege';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    if new.org_id is distinct from old.org_id then
      raise exception 'Une carte ne peut pas changer de propriétaire (CSE ou catalogue).' using errcode = 'check_violation';
    end if;

    if old.org_id is not null then
      if old.status in ('validated', 'retired') and (
           new.name       is distinct from old.name
        or new.category   is distinct from old.category
        or new.hp         is distinct from old.hp
        or new.abilities  is distinct from old.abilities
        or new.rarity_id  is distinct from old.rarity_id
        or new.image_path is distinct from old.image_path
      ) then
        raise exception 'Carte validée : son contenu ne peut plus être modifié.' using errcode = 'check_violation';
      end if;

      if not (
           old.status = new.status
        or (old.status = 'draft' and new.status in ('validated', 'retired'))
        or (old.status = 'validated' and new.status = 'retired')
      ) then
        raise exception 'Changement de statut impossible : % → %.', old.status, new.status
          using errcode = 'check_violation';
      end if;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$$;

create trigger cards_guard
  before insert or update or delete on kollex.cards
  for each row execute function kollex_private.cards_guard();

-- Seules les cartes du catalogue peuvent être exclues par un CSE.
create function kollex_private.card_exclusions_catalog_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from kollex.cards where id = new.card_id and org_id is not null) then
    raise exception 'Seules les cartes du catalogue peuvent être exclues.' using errcode = 'check_violation';
  end if;
  return new;
end
$$;

create trigger card_exclusions_catalog_only
  before insert or update on kollex.card_exclusions
  for each row execute function kollex_private.card_exclusions_catalog_only();

-- Une carte d'un CSE ne sert que dans ce CSE (exemplaire, paquet, pioche, génération).
create function kollex_private.check_card_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_card_org uuid;
begin
  if new.card_id is null then
    return new;
  end if;
  select org_id into v_card_org from kollex.cards where id = new.card_id;
  if v_card_org is not null and v_card_org <> new.org_id then
    raise exception 'Cette carte appartient à un autre CSE.' using errcode = 'check_violation';
  end if;
  return new;
end
$$;

create trigger card_instances_card_org before insert or update on kollex.card_instances
  for each row execute function kollex_private.check_card_org();
create trigger generations_card_org before insert or update on kollex.generations
  for each row execute function kollex_private.check_card_org();
create trigger miracle_picks_card_org before insert or update on kollex.miracle_picks
  for each row execute function kollex_private.check_card_org();
create trigger pack_cards_card_org before insert or update on kollex.pack_cards
  for each row execute function kollex_private.check_card_org();
create trigger first_acquisitions_card_org before insert or update on kollex.first_acquisitions
  for each row execute function kollex_private.check_card_org();

-- Un badge d'un CSE ne peut être obtenu que dans ce CSE.
create function kollex_private.user_badges_same_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from kollex.badges where id = new.badge_id and org_id is not null and org_id <> new.org_id) then
    raise exception 'Ce badge appartient à un autre CSE.' using errcode = 'check_violation';
  end if;
  return new;
end
$$;

create trigger user_badges_same_org before insert or update on kollex.user_badges
  for each row execute function kollex_private.user_badges_same_org();

-- Lancement du jeu : définitif.
create function kollex_private.org_state_launch_final()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.launched_at is not null and new.launched_at is distinct from old.launched_at then
    raise exception 'Le lancement du jeu est définitif : sa date ne peut plus être modifiée.'
      using errcode = 'check_violation';
  end if;
  return new;
end
$$;

create trigger org_state_launch_final before update of launched_at on kollex.org_state
  for each row execute function kollex_private.org_state_launch_final();

-- -----------------------------------------------------------------------------
-- 10. Aides RLS (kollex_private, security definer)
-- -----------------------------------------------------------------------------
-- Vrai si la ligne est du CSE de l'appelant et que Kollex y est actif.
create function kollex_private.in_my_org(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org is not null
     and p_org = platform_private.current_org_id()
     and platform_private.module_enabled('kollex')
$$;

comment on function kollex_private.in_my_org(uuid) is
  'Vrai si la ligne est du CSE de l''appelant et que Kollex y est actif (non suspendu). Aide RLS.';

-- Vrai si l'appelant est admin de ce CSE et que Kollex y est actif.
create function kollex_private.is_admin_of(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select kollex_private.in_my_org(p_org) and platform_private.is_org_admin()
$$;

comment on function kollex_private.is_admin_of(uuid) is
  'Vrai si l''appelant est admin du CSE de la ligne et que Kollex y est actif. Aide RLS.';

-- Vrai si la ligne est à l'appelant, dans son CSE, Kollex actif.
create function kollex_private.is_mine(p_org uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null and p_user = auth.uid() and kollex_private.in_my_org(p_org)
$$;

comment on function kollex_private.is_mine(uuid, uuid) is
  'Vrai si la ligne appartient à l''appelant, dans son CSE, Kollex actif. Aide RLS.';

-- Contenu commun (raretés, quêtes, catalogue, badges de la plateforme) : lisible
-- par les membres d'un CSE où Kollex est actif.
create function kollex_private.can_play()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select platform_private.current_org_id() is not null and platform_private.module_enabled('kollex')
$$;

comment on function kollex_private.can_play() is
  'Vrai si l''appelant est membre d''un CSE où Kollex est actif. Aide RLS (contenu commun).';

-- Paquet ouvert par l'appelant (pour lire son contenu).
create function kollex_private.is_my_pack(p_pack uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from kollex.pack_openings po where po.id = p_pack and po.user_id = auth.uid())
$$;

comment on function kollex_private.is_my_pack(uuid) is 'Vrai si le paquet a été ouvert par l''appelant. Aide RLS.';

-- Lot gagné par l'appelant (pour lire sa fiche).
create function kollex_private.won_ticket(p_ticket uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from kollex.gold_ticket_wins w where w.ticket_id = p_ticket and w.user_id = auth.uid())
$$;

comment on function kollex_private.won_ticket(uuid) is 'Vrai si l''appelant a gagné ce lot. Aide RLS.';

-- Badge obtenu par l'appelant (badges secrets).
create function kollex_private.has_badge(p_badge uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from kollex.user_badges ub where ub.badge_id = p_badge and ub.user_id = auth.uid())
$$;

comment on function kollex_private.has_badge(uuid) is 'Vrai si l''appelant a obtenu ce badge. Aide RLS.';

-- -----------------------------------------------------------------------------
-- 11. Vue de tirage (kollex_private, utilisée seulement par le tirage en K2)
-- -----------------------------------------------------------------------------
-- Cartes tirables pour le CSE de l'appelant : catalogue publié non exclu, et cartes
-- validées du CSE.
create view kollex_private.drawable_cards with (security_invoker = true) as
  select c.*
    from kollex.cards c
   where (c.org_id is null and c.status = 'published'
          and not exists (select 1 from kollex.card_exclusions e
                           where e.org_id = platform_private.current_org_id() and e.card_id = c.id))
      or (c.org_id = platform_private.current_org_id() and c.status = 'validated');

comment on view kollex_private.drawable_cards is
  'Cartes tirables pour le CSE de l''appelant. Interne : aucun droit pour les rôles de l''API.';

-- -----------------------------------------------------------------------------
-- 12. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
revoke all on all tables in schema kollex, kollex_private from public, anon, authenticated, service_role;
revoke execute on all functions in schema kollex, kollex_private from public, anon, authenticated, service_role;

grant select on all tables in schema kollex to authenticated;

grant execute on function
  kollex_private.in_my_org(uuid),
  kollex_private.is_admin_of(uuid),
  kollex_private.is_mine(uuid, uuid),
  kollex_private.can_play(),
  kollex_private.is_my_pack(uuid),
  kollex_private.won_ticket(uuid),
  kollex_private.has_badge(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- 13. Politiques RLS (second verrou) : lecture seulement
-- -----------------------------------------------------------------------------
alter table kollex.rarities           enable row level security;
alter table kollex.quests             enable row level security;
alter table kollex.org_state          enable row level security;
alter table kollex.players            enable row level security;
alter table kollex.cards              enable row level security;
alter table kollex.sets               enable row level security;
alter table kollex.card_exclusions    enable row level security;
alter table kollex.generations        enable row level security;
alter table kollex.credit_ledger      enable row level security;
alter table kollex.card_instances     enable row level security;
alter table kollex.pack_grants        enable row level security;
alter table kollex.pack_openings      enable row level security;
alter table kollex.gold_tickets       enable row level security;
alter table kollex.pack_cards         enable row level security;
alter table kollex.gold_ticket_wins   enable row level security;
alter table kollex.miracle_offers     enable row level security;
alter table kollex.miracle_picks      enable row level security;
alter table kollex.trades             enable row level security;
alter table kollex.instance_history   enable row level security;
alter table kollex.quest_progress     enable row level security;
alter table kollex.token_ledger       enable row level security;
alter table kollex.bonus_points       enable row level security;
alter table kollex.first_acquisitions enable row level security;
alter table kollex.badges             enable row level security;
alter table kollex.user_badges        enable row level security;
alter table kollex.notifications      enable row level security;
alter table kollex.feedback           enable row level security;
alter table kollex_private.game_config   enable row level security;
alter table kollex_private.pity_counters enable row level security;
-- kollex_private.game_config et pity_counters : aucune politique (aucun droit non plus).

-- Contenu commun : membres d'un CSE où Kollex est actif ; super-admin.
create policy rarities_select on kollex.rarities for select to authenticated
  using ((select kollex_private.can_play()) or (select platform_private.is_platform_admin()));
create policy quests_select on kollex.quests for select to authenticated
  using ((select kollex_private.can_play()) or (select platform_private.is_platform_admin()));

-- Tout le CSE : état du jeu, joueurs, extension, exclusions, collection, badges obtenus.
create policy org_state_select on kollex.org_state for select to authenticated
  using (kollex_private.in_my_org(org_id) or (select platform_private.is_platform_admin()));
create policy players_select on kollex.players for select to authenticated
  using (kollex_private.in_my_org(org_id) or (select platform_private.is_platform_admin()));
create policy sets_select on kollex.sets for select to authenticated
  using (kollex_private.in_my_org(org_id) or (select platform_private.is_platform_admin()));
create policy card_exclusions_select on kollex.card_exclusions for select to authenticated
  using (kollex_private.in_my_org(org_id) or (select platform_private.is_platform_admin()));
create policy card_instances_select on kollex.card_instances for select to authenticated
  using (kollex_private.in_my_org(org_id) or (select platform_private.is_platform_admin()));
create policy user_badges_select on kollex.user_badges for select to authenticated
  using (kollex_private.in_my_org(org_id) or (select platform_private.is_platform_admin()));

-- Cartes : catalogue publié ou retiré (contenu commun) ; cartes du CSE validées ou
-- retirées ; brouillons : admin du CSE.
create policy cards_select on kollex.cards for select to authenticated
  using (
    (select platform_private.is_platform_admin())
    or (org_id is null and status in ('published', 'retired') and (select kollex_private.can_play()))
    or (kollex_private.in_my_org(org_id) and (status in ('validated', 'retired') or kollex_private.is_admin_of(org_id)))
  );

-- Admin du CSE : créations IA, crédits, fiches des lots.
create policy generations_select on kollex.generations for select to authenticated
  using (kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin()));
create policy credit_ledger_select on kollex.credit_ledger for select to authenticated
  using (kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin()));
create policy gold_tickets_select on kollex.gold_tickets for select to authenticated
  using (kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin())
         or (kollex_private.in_my_org(org_id) and kollex_private.won_ticket(id)));

-- Les siens ; admin du CSE : tout son CSE ; super-admin : tout.
create policy pack_grants_select on kollex.pack_grants for select to authenticated
  using (kollex_private.is_mine(org_id, user_id) or kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin()));
create policy pack_openings_select on kollex.pack_openings for select to authenticated
  using (kollex_private.is_mine(org_id, user_id) or kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin()));
create policy pack_cards_select on kollex.pack_cards for select to authenticated
  using ((kollex_private.in_my_org(org_id) and kollex_private.is_my_pack(pack_id))
         or kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin()));
create policy gold_ticket_wins_select on kollex.gold_ticket_wins for select to authenticated
  using (kollex_private.is_mine(org_id, user_id) or kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin()));
create policy miracle_offers_select on kollex.miracle_offers for select to authenticated
  using (kollex_private.is_mine(org_id, user_id) or kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin()));
create policy miracle_picks_select on kollex.miracle_picks for select to authenticated
  using (kollex_private.is_mine(org_id, user_id) or kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin()));
create policy quest_progress_select on kollex.quest_progress for select to authenticated
  using (kollex_private.is_mine(org_id, user_id) or kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin()));
create policy token_ledger_select on kollex.token_ledger for select to authenticated
  using (kollex_private.is_mine(org_id, user_id) or kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin()));
create policy bonus_points_select on kollex.bonus_points for select to authenticated
  using (kollex_private.is_mine(org_id, user_id) or kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin()));
create policy feedback_select on kollex.feedback for select to authenticated
  using (kollex_private.is_mine(org_id, author_id) or kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin()));

-- Échanges et historique : les parties concernées ; admin du CSE ; super-admin.
create policy trades_select on kollex.trades for select to authenticated
  using (kollex_private.is_mine(org_id, from_user) or kollex_private.is_mine(org_id, to_user)
         or kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin()));
create policy instance_history_select on kollex.instance_history for select to authenticated
  using (kollex_private.is_mine(org_id, from_owner) or kollex_private.is_mine(org_id, to_owner)
         or kollex_private.is_admin_of(org_id) or (select platform_private.is_platform_admin()));

-- Premières acquisitions : les siennes (le classement passe par une fonction, K2).
create policy first_acquisitions_select on kollex.first_acquisitions for select to authenticated
  using (kollex_private.is_mine(org_id, user_id) or (select platform_private.is_platform_admin()));

-- Notifications : leur seul destinataire (super-admin compris : pas d'accès).
create policy notifications_select on kollex.notifications for select to authenticated
  using (kollex_private.is_mine(org_id, user_id));

-- Badges : ceux de la plateforme et de son CSE ; un badge secret n'est visible que
-- de l'admin du CSE et de ceux qui l'ont obtenu.
create policy badges_select on kollex.badges for select to authenticated
  using (
    (select platform_private.is_platform_admin())
    or ((org_id is null and (select kollex_private.can_play())) or kollex_private.in_my_org(org_id))
       and (not is_secret or (select platform_private.is_org_admin()) or kollex_private.has_badge(id))
  );

-- -----------------------------------------------------------------------------
-- 14. Données de référence (copiées de kollek-dev le 13/12/2026)
-- -----------------------------------------------------------------------------
insert into kollex.rarities
  (id, code, name, symbol, slot4_rate, slot5_rate, god_rate, points, tradable, weekly_trade_limit, min_after_exclusion) values
  (1, 'common',    'Commune',     '◆',   0,      0,      0,      1,  true,  null, 30),
  (2, 'uncommon',  'Peu commune', '◆◆',  83.720, 49.700, 0,      2,  true,  null, 24),
  (3, 'rare',      'Rare',        '◆◆◆', 10.000, 26.000, 0,      4,  true,  null, 11),
  (4, 'epic',      'Épique',      '★',   5.000,  19.000, 50.000, 8,  true,  1,    8),
  (5, 'legendary', 'Légendaire',  '★★',  1.280,  5.300,  50.000, 15, false, null, 5);

insert into kollex.quests (code, label) values
  ('login',     'Se connecter'),
  ('open_pack', 'Ouvrir son paquet'),
  ('trade',     'Réaliser un échange');

insert into kollex.badges (id, org_id, name, icon, description, kind, is_secret, condition) values
  ('398da777-1c5e-4918-a373-be972b561440', null, 'Premier paquet', '🎁', 'Ouvrir son premier paquet.', 'auto', false, '{"type": "packs_opened", "value": 1}'),
  ('5a8ff1bc-5acc-49db-b9da-2abfdb739c4a', null, 'Week-end',       '🏖️', 'Ouvrir un paquet le samedi ou le dimanche.', 'auto', true, '{"type": "opened_weekend", "value": true}'),
  ('c30f0e9a-c52d-4aa9-a5a1-ce4bb1e1d479', null, 'Lève-tôt',       '🌅', 'Ouvrir un paquet entre minuit et 7 h.', 'auto', true, '{"type": "opened_night", "value": {"from": 0, "to": 7}}'),
  ('d5858b21-4cb3-4d0a-8dbb-c4f2971fcc65', null, 'Collectionneur', '📚', 'Posséder 50 cartes différentes.', 'auto', false, '{"type": "distinct_cards", "value": 50}');

insert into kollex_private.game_config (key, value, description) values
  ('god_pack_rate',               '0.1', 'Chance d''un god pack, en %.'),
  ('gold_ticket_rate',            '0.1', 'Chance de ticket d''or par paquet et par lot actif, en %. Cachée aux joueurs.'),
  ('miracle_bonus_points',        '1',   'Points bonus du collègue dont la carte est piochée.'),
  ('miracle_offer_size',          '10',  'Nombre de paquets proposés à la pioche miracle.'),
  ('miracle_window_hours',        '24',  'Ancienneté maximale des paquets proposés, en heures.'),
  ('night_end_hour',              '7',   'Fin de la nuit (badge Lève-tôt), heure de Paris.'),
  ('night_start_hour',            '0',   'Début de la nuit (badge Lève-tôt), heure de Paris.'),
  ('pity_threshold',              '7',   'Paquets sans Épique ou mieux avant le rattrapage caché.'),
  ('rarity_complete_bonus_points','10',  'Points bonus pour une rareté complétée.'),
  ('tokens_per_pack',             '7',   'Jetons pour un paquet gratuit.'),
  ('trade_ttl_hours',             '48',  'Durée d''une offre d''échange, en heures.');

-- -----------------------------------------------------------------------------
-- 15. Images (Storage) : remplies en K3
-- -----------------------------------------------------------------------------
-- Catalogue : bucket public (lecture par URL publique), écriture par le serveur seul
-- (aucune politique d'écriture).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kollex-catalogue', 'kollex-catalogue', true, 5242880, array['image/webp', 'image/png', 'image/jpeg']);

-- Tickets d'or : bucket privé, un dossier par CSE (<org_id>/…). Lecture (URL signées)
-- par les membres du CSE, Kollex actif ; écriture par les fonctions admin (K2/K5).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kollex-tickets-or', 'kollex-tickets-or', false, 5242880, array['image/webp', 'image/png', 'image/jpeg']);

create policy kollex_tickets_or_select on storage.objects for select to authenticated
  using (
    bucket_id = 'kollex-tickets-or'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.module_enabled('kollex'))
  );

-- Super-admins : suppression d'un client ; l'application vide le dossier du CSE.
create policy kollex_tickets_or_platform_select on storage.objects for select to authenticated
  using (bucket_id = 'kollex-tickets-or' and (select platform_private.is_platform_admin()));

create policy kollex_tickets_or_platform_delete on storage.objects for delete to authenticated
  using (bucket_id = 'kollex-tickets-or' and (select platform_private.is_platform_admin()));
