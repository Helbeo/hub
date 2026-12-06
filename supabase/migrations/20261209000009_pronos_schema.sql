-- =============================================================================
-- HUB — PRONOS P1 — Migration 9 : schéma `pronos` (catalogue, concours, questions,
-- pronostics) et enregistrement d'un pronostic verrouillé côté serveur
-- -----------------------------------------------------------------------------
-- Premier module natif du HUB. Aucune authentification, aucun CSE, aucun rôle
-- propres à PRONOS : tout vient du socle (platform.memberships, org_modules).
-- Modèle et décisions : docs/phases/plan-p1.md.
--
-- Deux familles de tables :
--   • Catalogue Éditeur, commun à tous les CSE (pas d'org_id) : competitions,
--     teams, stages, matches. Lu par les membres d'un CSE où PRONOS est actif ;
--     écrit par migration (puis par l'import de l'API sportive, tâche à venir).
--   • Données d'un CSE (org_id partout) : contests, questions, question_choices,
--     contest_rules, participants, rule_acceptances, predictions.
--
-- Double verrou (comme le socle) :
--   1. Droits SQL : anon n'a rien ; authenticated LIT seulement ; aucune écriture
--      directe pour personne. Les écritures passent par des fonctions security
--      definer (ici pronos.save_prediction ; celles de l'admin viendront ensuite).
--   2. RLS : CSE de l'appelant ET module PRONOS actif (non suspendu) pour ce CSE ;
--      super-admin : tout (comme le socle), SAUF le contenu des pronostics des autres
--      avant le verrouillage.
-- Clés étrangères composites : une ligne ne peut désigner que des lignes de son
-- propre CSE (contest ↔ question ↔ choix ↔ règlement ↔ participant ↔ pronostic), et
-- une question de match ne peut désigner qu'un match de la compétition du concours.
--
-- Règles portées par la base (décisions P1 : docs/phases/plan-p1.md) :
--   • score officiel = temps réglementaire ;
--   • un pronostic se saisit et se modifie jusqu'au verrouillage, jamais après
--     (coup d'envoi du match, ou date de verrouillage de la question libre) ;
--   • inscription explicite au premier pronostic, avec acceptation de la version en
--     vigueur du règlement (versionné ; nouvelle version = nouvelle acceptation) ;
--   • « saisie close » et « contenu révélé » sont distincts : un match reporté ferme la
--     saisie sans révéler ; la révélation (coup d'envoi passé et match en cours ou
--     terminé, locks_at passé, question résolue) est persistée et irréversible ;
--   • le contenu des pronostics des autres est invisible avant la révélation pour
--     tout le monde (membres, admins du CSE, super-admin) ; seul le nombre est visible ;
--   • départ d'un membre : participation et pronostics gardés, anonymisés (user_id null).
-- Vérifié par supabase/tests/60_pronos.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Schémas
-- -----------------------------------------------------------------------------
create schema pronos;
comment on schema pronos is
  'Module PRONOS : concours de pronostics. Exposé par l''API ; GRANT explicites ; RLS sur toutes les tables.';

-- Aide RLS du module : jamais exposé par l'API (scripts/check-exposed-schemas.mjs).
create schema pronos_private;
comment on schema pronos_private is
  'Fonctions d''aide RLS du module PRONOS. Jamais exposé par l''API.';

grant usage on schema pronos to authenticated, service_role;
grant usage on schema pronos_private to authenticated;

alter default privileges for role postgres in schema pronos revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema pronos revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema pronos revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema pronos_private revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema pronos_private revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema pronos_private revoke execute on functions from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Catalogue Éditeur (commun à tous les CSE)
-- -----------------------------------------------------------------------------
-- Intitulés génériques seulement : aucun nom ni logo protégé (règle du projet).
create table pronos.competitions (
  id         uuid primary key default gen_random_uuid(),
  sport      text not null check (sport in ('football', 'rugby')),
  name       text not null check (char_length(btrim(name)) between 1 and 120),
  season     text not null check (char_length(btrim(season)) between 1 and 20),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at >= starts_at)
);

comment on table pronos.competitions is
  'Catalogue Éditeur : compétitions prêtes à l''emploi (intitulés génériques). Communes à tous les CSE.';

create table pronos.teams (
  id         uuid primary key default gen_random_uuid(),
  sport      text not null check (sport in ('football', 'rugby')),
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  short_name text check (short_name ~ '^[A-Z]{2,4}$'),
  -- Code du drapeau libre de droits (ISO 3166-1 alpha-2, ou sous-division comme gb-eng).
  flag       text check (flag ~ '^[a-z]{2}(-[a-z]{2,3})?$'),
  created_at timestamptz not null default now(),
  unique (sport, name)
);

comment on table pronos.teams is
  'Catalogue Éditeur : équipes (sélections, clubs). flag = code du drapeau libre de droits, jamais un logo.';

create table pronos.stages (
  id             uuid primary key default gen_random_uuid(),
  competition_id uuid not null references pronos.competitions (id) on delete cascade,
  code           text not null check (code ~ '^[a-z][a-z0-9_]{1,30}$'),
  name           text not null check (char_length(btrim(name)) between 1 and 60),
  position       smallint not null default 0,
  knockout       boolean not null default false,
  unique (competition_id, code),
  unique (id, competition_id)
);

comment on table pronos.stages is
  'Catalogue Éditeur : phases d''une compétition (groupes, huitièmes…). code = clé des coefficients du barème.';

create table pronos.matches (
  id             uuid primary key default gen_random_uuid(),
  competition_id uuid not null references pronos.competitions (id) on delete cascade,
  stage_id       uuid not null,
  -- Équipes inconnues tant que l'affiche n'est pas connue (phases finales) :
  -- on affiche alors home_label / away_label (« Vainqueur groupe A »).
  home_team_id   uuid references pronos.teams (id),
  away_team_id   uuid references pronos.teams (id),
  home_label     text check (char_length(home_label) <= 60),
  away_label     text check (char_length(away_label) <= 60),
  kickoff_at     timestamptz not null,
  status         text not null default 'prevu'
                 check (status in ('prevu', 'en_cours', 'termine', 'reporte', 'annule')),
  -- Score officiel à la fin du TEMPS RÉGLEMENTAIRE (décision P1) : prolongations et
  -- tirs au but ne comptent pas ; « Qui se qualifie ? » est une question libre à part.
  home_score     smallint check (home_score between 0 and 200),
  away_score     smallint check (away_score between 0 and 200),
  external_ref   text unique,
  updated_at     timestamptz not null default now(),
  unique (id, competition_id),
  foreign key (stage_id, competition_id) references pronos.stages (id, competition_id) on delete cascade,
  check (home_team_id is null or away_team_id is null or home_team_id <> away_team_id),
  check ((home_score is null) = (away_score is null)),
  -- Un match terminé a un résultat officiel ; sans résultat, il n'est pas compté.
  check (status <> 'termine' or home_score is not null)
);

create index matches_stage_idx on pronos.matches (stage_id, competition_id);
create index matches_kickoff_idx on pronos.matches (competition_id, kickoff_at);
create index matches_home_team_idx on pronos.matches (home_team_id);
create index matches_away_team_idx on pronos.matches (away_team_id);

comment on table pronos.matches is
  'Catalogue Éditeur : matchs. Résultat officiel alimenté par l''API sportive (à venir) ou corrigé à la main. '
  'Le pronostic se verrouille à kickoff_at ; reporte/annule ferment la saisie.';

-- -----------------------------------------------------------------------------
-- 3. Concours d'un CSE
-- -----------------------------------------------------------------------------
-- kind = evenement : grand événement adossé à une compétition du catalogue.
-- kind = quotidien : fil de questions libres ; une saison = un concours.
create table pronos.contests (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references platform.organizations (id) on delete cascade,
  kind                  text not null check (kind in ('evenement', 'quotidien')),
  competition_id        uuid references pronos.competitions (id),
  title                 text not null check (char_length(btrim(title)) between 1 and 120),
  status                text not null default 'brouillon' check (status in ('brouillon', 'ouvert', 'termine')),
  starts_at             timestamptz not null default now(),
  -- Verrouillage par défaut des questions libres, et résolution du concours.
  closes_at             timestamptz not null,
  resolves_at           timestamptz not null,
  -- Barème (règles par défaut du projet : 3 / 1 / 0).
  points_exact          smallint not null default 3 check (points_exact between 0 and 100),
  points_outcome        smallint not null default 1 check (points_outcome between 0 and 100),
  points_goal_diff      smallint not null default 0 check (points_goal_diff between 0 and 100),
  -- Coefficients par phase : {"<code de phase>": 2, …} ; absent = 1.
  stage_multipliers     jsonb not null default '{}'::jsonb check (jsonb_typeof(stage_multipliers) = 'object'),
  -- Prono par défaut 1-1 si rien n'est saisi au coup d'envoi : désactivé par défaut.
  default_score_enabled boolean not null default false,
  created_by            uuid,
  created_at            timestamptz not null default now(),
  check ((kind = 'evenement') = (competition_id is not null)),
  check (closes_at >= starts_at and resolves_at >= closes_at),
  unique (id, org_id),
  unique (id, org_id, competition_id),
  foreign key (org_id, created_by) references platform.memberships (org_id, user_id) on delete set null (created_by)
);

create index contests_org_idx on pronos.contests (org_id, status);
create index contests_competition_idx on pronos.contests (competition_id);
create index contests_created_by_idx on pronos.contests (org_id, created_by);

comment on table pronos.contests is
  'Concours d''un CSE. evenement = adossé à une compétition du catalogue ; quotidien = questions libres, une saison par concours. '
  'brouillon : visible des seuls admins du CSE.';

-- -----------------------------------------------------------------------------
-- 4. Questions : un match n'est qu'un type de question
-- -----------------------------------------------------------------------------
create table pronos.questions (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null,
  contest_id       uuid not null,
  kind             text not null check (kind in ('score', 'choix', 'oui_non', 'nombre')),
  -- Question de match : match du catalogue, compétition du concours (renseignée
  -- seulement dans ce cas, pour la clé composite ci-dessous).
  match_id         uuid,
  competition_id   uuid,
  label            text check (char_length(btrim(label)) between 1 and 200),
  -- Question libre : sa date de verrouillage. Question de match : null, on prend le coup d'envoi.
  locks_at         timestamptz,
  status           text not null default 'ouverte' check (status in ('ouverte', 'resolue', 'annulee')),
  position         integer not null default 0,
  -- Points d'une question choix, oui/non ou nombre (3 par défaut, décision P1).
  -- Les questions de score suivent le barème du concours.
  points           smallint not null default 3 check (points between 0 and 100),
  -- Bonne réponse d'une question libre (saisie par l'admin, tâche à venir).
  answer_home      smallint check (answer_home between 0 and 200),
  answer_away      smallint check (answer_away between 0 and 200),
  answer_choice_id uuid,
  answer_number    numeric check (answer_number is null
                                  or (answer_number <> 'NaN' and answer_number between -1000000000 and 1000000000)),
  answer_bool      boolean,
  resolved_at      timestamptz,
  -- Révélation du contenu des pronostics, posée au premier passage et IRRÉVERSIBLE
  -- (triggers de la section 6) : une question révélée ne rouvre jamais la saisie,
  -- même si la date du match ou locks_at change ensuite.
  revealed_at      timestamptz,
  created_at       timestamptz not null default now(),
  unique (id, org_id),
  unique (id, contest_id, org_id),
  unique (contest_id, match_id),
  foreign key (contest_id, org_id) references pronos.contests (id, org_id) on delete cascade,
  foreign key (contest_id, org_id, competition_id) references pronos.contests (id, org_id, competition_id) on delete cascade,
  foreign key (match_id, competition_id) references pronos.matches (id, competition_id),
  check ((match_id is null) = (competition_id is null)),
  check (match_id is null or kind = 'score'),
  check ((match_id is null) <> (locks_at is null)),
  check (match_id is not null or label is not null)
);

create index questions_match_idx on pronos.questions (match_id, competition_id);
create index questions_contest_idx on pronos.questions (contest_id, org_id, competition_id);
create index questions_org_idx on pronos.questions (org_id);

comment on table pronos.questions is
  'Questions d''un concours : score (match du catalogue ou affiche libre), choix unique, oui/non, nombre (le plus proche). '
  'Verrouillage : coup d''envoi du match, sinon locks_at.';

create table pronos.question_choices (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  question_id uuid not null,
  label       text not null check (char_length(btrim(label)) between 1 and 120),
  team_id     uuid references pronos.teams (id),
  position    smallint not null default 0,
  unique (id, question_id),
  unique (question_id, label),
  foreign key (question_id, org_id) references pronos.questions (id, org_id) on delete cascade
);

create index question_choices_org_idx on pronos.question_choices (question_id, org_id);
create index question_choices_team_idx on pronos.question_choices (team_id);

comment on table pronos.question_choices is 'Choix proposés pour une question à choix unique (une équipe du catalogue, ou un libellé libre).';

-- La bonne réponse d'une question à choix est un de SES choix.
alter table pronos.questions
  add foreign key (answer_choice_id, id) references pronos.question_choices (id, question_id);
create index questions_answer_choice_idx on pronos.questions (answer_choice_id, id);

-- -----------------------------------------------------------------------------
-- 5. Règlement versionné, participants, acceptations, pronostics
-- -----------------------------------------------------------------------------
-- Règlement d'un concours : chaque version est gardée ; la version en vigueur est
-- la plus haute. Une nouvelle version demande une nouvelle acceptation.
create table pronos.contest_rules (
  contest_id   uuid not null,
  org_id       uuid not null,
  version      integer not null check (version >= 1),
  body         text not null check (char_length(btrim(body)) between 1 and 50000),
  published_at timestamptz not null default now(),
  primary key (contest_id, version),
  foreign key (contest_id, org_id) references pronos.contests (id, org_id) on delete cascade
);

create index contest_rules_contest_org_idx on pronos.contest_rules (contest_id, org_id);

comment on table pronos.contest_rules is
  'Règlement d''un concours, versionné (version en vigueur = la plus haute). Toutes les versions sont gardées.';

-- Participant : inscription explicite, déclenchée au premier pronostic (fenêtre
-- « Je participe » + « J'accepte le règlement »). joined_at départage les égalités.
-- Départ du CSE (memberships supprimée) : user_id passe à null, de façon
-- irréversible ; la ligne, son org_id et ses pronostics restent (« Ancien
-- participant ») : le classement ne change pas rétroactivement.
create table pronos.participants (
  id          uuid primary key default gen_random_uuid(),
  contest_id  uuid not null,
  org_id      uuid not null,
  user_id     uuid,
  joined_at   timestamptz not null default now(),
  excluded_at timestamptz,
  unique (contest_id, user_id),
  unique (id, contest_id),
  foreign key (contest_id, org_id) references pronos.contests (id, org_id) on delete cascade,
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete set null (user_id)
);

create index participants_contest_org_idx on pronos.participants (contest_id, org_id);
create index participants_member_idx on pronos.participants (org_id, user_id);

comment on table pronos.participants is
  'Participation d''un membre à un concours. user_id null = ancien participant anonymisé (départ du CSE, irréversible). '
  'excluded_at : modération par l''admin du CSE.';
comment on column pronos.participants.user_id is
  'Compte du participant ; mis à null au départ du CSE (anonymisation irréversible, aucun autre lien vers le compte).';

-- Preuve d'acceptation : une ligne par version acceptée, avec sa date.
create table pronos.rule_acceptances (
  participant_id uuid not null,
  contest_id     uuid not null,
  org_id         uuid not null,
  version        integer not null,
  accepted_at    timestamptz not null default now(),
  primary key (participant_id, version),
  foreign key (participant_id, contest_id) references pronos.participants (id, contest_id) on delete cascade,
  foreign key (contest_id, version) references pronos.contest_rules (contest_id, version),
  foreign key (contest_id, org_id) references pronos.contests (id, org_id) on delete cascade
);

create index rule_acceptances_participant_idx on pronos.rule_acceptances (participant_id, contest_id);
create index rule_acceptances_rules_idx on pronos.rule_acceptances (contest_id, version);
create index rule_acceptances_contest_org_idx on pronos.rule_acceptances (contest_id, org_id);

comment on table pronos.rule_acceptances is 'Acceptations du règlement : version acceptée et date, par participant.';

create table pronos.predictions (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null,
  contest_id     uuid not null,
  question_id    uuid not null,
  participant_id uuid not null,
  home_score     smallint check (home_score between 0 and 99),
  away_score     smallint check (away_score between 0 and 99),
  choice_id      uuid,
  number_value   numeric check (number_value is null
                                or (number_value <> 'NaN' and number_value between -1000000000 and 1000000000)),
  bool_value     boolean,
  -- 1-1 enregistré automatiquement (option du concours), et non saisi.
  is_default     boolean not null default false,
  -- Calcul des points (moteur : P2). null = pas encore calculé.
  points         smallint,
  scored_at      timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (question_id, participant_id),
  foreign key (question_id, contest_id, org_id) references pronos.questions (id, contest_id, org_id) on delete cascade,
  foreign key (participant_id, contest_id) references pronos.participants (id, contest_id) on delete cascade,
  foreign key (choice_id, question_id) references pronos.question_choices (id, question_id) on delete cascade,
  check ((home_score is null) = (away_score is null)),
  check (num_nonnulls(home_score, choice_id, number_value, bool_value) = 1)
);

create index predictions_question_idx on pronos.predictions (question_id, contest_id, org_id);
create index predictions_participant_idx on pronos.predictions (participant_id, contest_id);
create index predictions_choice_idx on pronos.predictions (choice_id, question_id);
create index predictions_org_idx on pronos.predictions (org_id);

comment on table pronos.predictions is
  'Pronostic d''un participant sur une question. Écrit uniquement par pronos.save_prediction (verrouillage côté serveur). '
  'Contenu invisible de tous (admins et super-admin compris) avant le verrouillage, sauf de son auteur.';

-- -----------------------------------------------------------------------------
-- 6. Aide RLS (pronos_private, security definer : lit sans repasser par la RLS)
-- -----------------------------------------------------------------------------
-- Instant de verrouillage d'une question : coup d'envoi du match, sinon locks_at.
create function pronos_private.question_lock_at(p_question uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(m.kickoff_at, q.locks_at)
    from pronos.questions q
    left join pronos.matches m on m.id = q.match_id
   where q.id = p_question
$$;

-- Deux notions séparées (relecture de Lucas) :
--   • saisie close   : plus de pronostic possible ;
--   • contenu révélé : les pronostics des autres deviennent visibles.
-- Un match reporté ferme la saisie SANS révéler ; reprogrammé avant révélation, il
-- rouvre la saisie, contenu toujours masqué. Une fois révélée, une question l'est
-- pour toujours (questions.revealed_at) et sa saisie ne rouvre jamais.

-- Condition de révélation calculée sur l'état courant : coup d'envoi passé ET match
-- en cours ou terminé ; question libre dont locks_at est passé ; question résolue.
create function pronos_private.reveal_condition(p_match_kickoff timestamptz, p_match_status text,
                                                p_locks_at timestamptz, p_question_status text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- Jamais null : chaque terme est ramené à faux.
  select coalesce(p_question_status = 'resolue', false)
      or coalesce(p_match_status is null and now() >= p_locks_at, false)
      or coalesce(p_match_status in ('en_cours', 'termine') and now() >= p_match_kickoff, false)
$$;

create function pronos_private.question_revealed(p_question uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select q.revealed_at is not null
           or pronos_private.reveal_condition(m.kickoff_at, m.status, q.locks_at, q.status)
      from pronos.questions q
      left join pronos.matches m on m.id = q.match_id
     where q.id = p_question), false)
$$;

create function pronos_private.question_closed(p_question uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select q.revealed_at is not null
           or pronos_private.reveal_condition(m.kickoff_at, m.status, q.locks_at, q.status)
           or now() >= coalesce(m.kickoff_at, q.locks_at)
           or q.status <> 'ouverte'
           or coalesce(m.status <> 'prevu', false)
      from pronos.questions q
      left join pronos.matches m on m.id = q.match_id
     where q.id = p_question), true)
$$;

comment on function pronos_private.question_lock_at(uuid) is 'Instant de verrouillage d''une question (coup d''envoi, sinon locks_at).';
comment on function pronos_private.reveal_condition(timestamptz, text, timestamptz, text) is
  'Condition de révélation sur l''état courant (coup d''envoi passé et match en cours ou terminé ; locks_at passé ; question résolue).';
comment on function pronos_private.question_revealed(uuid) is
  'Vrai si le contenu des pronostics des autres est visible (révélation persistée ou condition remplie). Faux pour un match reporté. Aide RLS.';
comment on function pronos_private.question_closed(uuid) is
  'Vrai si la saisie est impossible (révélée, coup d''envoi ou locks_at passé, question non ouverte, match pas « prevu »). Utilisée par save_prediction.';

-- Persistance de la révélation : AVANT que les données qui la fondent changent,
-- l'état révélé est figé dans questions.revealed_at.
-- 1. Question : revealed_at ne s'efface jamais ; posée si l'ancien état était révélé.
create function pronos_private.questions_keep_revealed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_kickoff timestamptz; v_status text;
begin
  if old.revealed_at is not null then
    new.revealed_at := old.revealed_at;
    return new;
  end if;
  if old.match_id is not null then
    select m.kickoff_at, m.status into v_kickoff, v_status from pronos.matches m where m.id = old.match_id;
  end if;
  if pronos_private.reveal_condition(v_kickoff, v_status, old.locks_at, old.status) then
    new.revealed_at := now();
  end if;
  return new;
end
$$;

create trigger questions_keep_revealed
  before update on pronos.questions
  for each row execute function pronos_private.questions_keep_revealed();

-- 2. Match du catalogue : si son ancien état révélait ses questions (tous les CSE),
--    elles sont marquées révélées avant que la date ou le statut ne change.
create function pronos_private.matches_persist_reveal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pronos_private.reveal_condition(old.kickoff_at, old.status, null, null) then
    update pronos.questions q set revealed_at = now()
     where q.match_id = old.id and q.revealed_at is null;
  end if;
  return new;
end
$$;

create trigger matches_persist_reveal
  before update on pronos.matches
  for each row execute function pronos_private.matches_persist_reveal();

comment on function pronos_private.questions_keep_revealed() is
  'Trigger : revealed_at irréversible ; posée si l''état avant modification révélait la question.';
comment on function pronos_private.matches_persist_reveal() is
  'Trigger : avant tout changement d''un match, fige la révélation de ses questions si elle était acquise.';

-- Vrai si PRONOS est actif pour le CSE de l'appelant et que la ligne est de ce CSE.
create function pronos_private.in_my_org(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org is not null
     and p_org = platform_private.current_org_id()
     and platform_private.module_enabled('pronos')
$$;

comment on function pronos_private.in_my_org(uuid) is
  'Vrai si la ligne est du CSE de l''appelant et que PRONOS y est actif (non suspendu). Aide RLS.';

-- -----------------------------------------------------------------------------
-- 7. Enregistrer un pronostic (seule écriture d'un salarié)
-- -----------------------------------------------------------------------------
-- Un seul message pour « n'existe pas », « autre CSE » et « brouillon » : aucune énumération.
-- Inscription explicite au premier pronostic : sans acceptation de la version en
-- vigueur du règlement (p_accept_rules_version), refus « Acceptation du règlement
-- requise. » ; l'écran affiche alors « Je participe » + « J'accepte le règlement »
-- et rappelle la fonction avec la version. Même chose après une nouvelle version.
-- Modifier = rappeler la fonction : la valeur est remplacée et les points remis à
-- null (recalcul par le moteur).
create function pronos.save_prediction(
  p_question_id          uuid,
  p_home                 smallint default null,
  p_away                 smallint default null,
  p_choice_id            uuid default null,
  p_number               numeric default null,
  p_bool                 boolean default null,
  p_accept_rules_version integer default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_org   uuid := platform_private.current_org_id();
  v_q     pronos.questions%rowtype;
  v_c     pronos.contests%rowtype;
  v_m     pronos.matches%rowtype;
  v_p     pronos.participants%rowtype;
  v_rules integer;
  v_id    uuid;
begin
  if v_user is null or v_org is null then
    raise exception 'Accès refusé.';
  end if;
  if not platform_private.module_enabled('pronos') then
    raise exception 'Module indisponible.';
  end if;

  select * into v_q from pronos.questions q where q.id = p_question_id and q.org_id = v_org;
  if not found then
    raise exception 'Question introuvable.';
  end if;
  select * into v_c from pronos.contests c where c.id = v_q.contest_id;
  if v_c.status = 'brouillon' then
    raise exception 'Question introuvable.';
  end if;
  if v_c.status <> 'ouvert' then
    raise exception 'Concours terminé.';
  end if;

  -- Verrouillage côté serveur : coup d'envoi, ou date de la question libre.
  if v_q.match_id is not null then
    select * into v_m from pronos.matches m where m.id = v_q.match_id;
    if v_m.home_team_id is null or v_m.away_team_id is null then
      raise exception 'Affiche pas encore connue.';
    end if;
  end if;
  if pronos_private.question_closed(v_q.id) then
    raise exception 'Pronostics clos pour cette question.';
  end if;

  -- Une valeur, et seulement celle du type de la question.
  if (v_q.kind = 'score' and (p_home is null or p_away is null or num_nonnulls(p_choice_id, p_number, p_bool) > 0))
     or (v_q.kind = 'choix' and (p_choice_id is null or num_nonnulls(p_home, p_away, p_number, p_bool) > 0))
     or (v_q.kind = 'oui_non' and (p_bool is null or num_nonnulls(p_home, p_away, p_choice_id, p_number) > 0))
     or (v_q.kind = 'nombre' and (p_number is null or num_nonnulls(p_home, p_away, p_choice_id, p_bool) > 0)) then
    raise exception 'Réponse invalide.';
  end if;
  if p_home not between 0 and 99 or p_away not between 0 and 99
     or p_number = 'NaN' or p_number not between -1000000000 and 1000000000 then
    raise exception 'Réponse invalide.';
  end if;
  if p_choice_id is not null and not exists (
       select 1 from pronos.question_choices qc where qc.id = p_choice_id and qc.question_id = v_q.id) then
    raise exception 'Réponse invalide.';
  end if;

  -- Règlement en vigueur (obligatoire pour participer).
  select max(r.version) into v_rules from pronos.contest_rules r where r.contest_id = v_c.id;
  if v_rules is null then
    raise exception 'Règlement pas encore publié.';
  end if;

  select * into v_p from pronos.participants p where p.contest_id = v_c.id and p.user_id = v_user;
  if found and v_p.excluded_at is not null then
    raise exception 'Participation suspendue par l''organisateur.';
  end if;
  if not found or not exists (
       select 1 from pronos.rule_acceptances a where a.participant_id = v_p.id and a.version = v_rules) then
    if p_accept_rules_version is distinct from v_rules then
      raise exception 'Acceptation du règlement requise.';
    end if;
    if v_p.id is null then
      insert into pronos.participants (contest_id, org_id, user_id)
      values (v_c.id, v_org, v_user)
      on conflict (contest_id, user_id) do nothing;
      select * into v_p from pronos.participants p where p.contest_id = v_c.id and p.user_id = v_user;
    end if;
    insert into pronos.rule_acceptances (participant_id, contest_id, org_id, version)
    values (v_p.id, v_c.id, v_org, v_rules)
    on conflict (participant_id, version) do nothing;
  end if;

  insert into pronos.predictions as pr
    (org_id, contest_id, question_id, participant_id, home_score, away_score, choice_id, number_value, bool_value)
  values (v_org, v_c.id, v_q.id, v_p.id, p_home, p_away, p_choice_id, p_number, p_bool)
  on conflict (question_id, participant_id) do update
    set home_score = excluded.home_score,
        away_score = excluded.away_score,
        choice_id = excluded.choice_id,
        number_value = excluded.number_value,
        bool_value = excluded.bool_value,
        is_default = false,
        points = null,
        scored_at = null,
        updated_at = now()
  returning pr.id into v_id;
  return v_id;
end
$$;

comment on function pronos.save_prediction(uuid, smallint, smallint, uuid, numeric, boolean, integer) is
  'Salarié : enregistre ou modifie son pronostic, refusé après le verrouillage (côté serveur). '
  'Au premier pronostic ou après une nouvelle version du règlement : acceptation obligatoire (p_accept_rules_version).';

-- Nombre de pronostics par question d'un concours visible : la seule information
-- sur les pronostics des autres avant le coup d'envoi (jamais leur contenu).
create function pronos.question_prediction_counts(p_contest_id uuid)
returns table (question_id uuid, predictions integer)
language sql
stable
security definer
set search_path = ''
as $$
  select q.id, (select count(*)::integer from pronos.predictions pr where pr.question_id = q.id)
    from pronos.questions q
    join pronos.contests c on c.id = q.contest_id
   where c.id = p_contest_id
     and ((pronos_private.in_my_org(c.org_id) and (c.status <> 'brouillon' or platform_private.is_org_admin()))
          or platform_private.is_platform_admin())
   order by q.position, q.id
$$;

comment on function pronos.question_prediction_counts(uuid) is
  'Nombre de pronostics par question d''un concours visible par l''appelant (jamais leur contenu).';

-- -----------------------------------------------------------------------------
-- 8. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
revoke all on all tables in schema pronos from public, anon, authenticated, service_role;
revoke execute on all functions in schema pronos, pronos_private from public, anon, authenticated, service_role;

grant select on
  pronos.competitions, pronos.teams, pronos.stages, pronos.matches,
  pronos.contests, pronos.questions, pronos.question_choices, pronos.contest_rules,
  pronos.participants, pronos.rule_acceptances, pronos.predictions
to authenticated;

grant execute on function
  pronos_private.question_lock_at(uuid),
  pronos_private.question_closed(uuid),
  pronos_private.question_revealed(uuid),
  pronos_private.in_my_org(uuid)
to authenticated;
grant execute on function
  pronos.save_prediction(uuid, smallint, smallint, uuid, numeric, boolean, integer),
  pronos.question_prediction_counts(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- 9. Politiques RLS (second verrou) : lecture seulement
-- -----------------------------------------------------------------------------
alter table pronos.competitions     enable row level security;
alter table pronos.teams            enable row level security;
alter table pronos.stages           enable row level security;
alter table pronos.matches          enable row level security;
alter table pronos.contests         enable row level security;
alter table pronos.questions        enable row level security;
alter table pronos.question_choices enable row level security;
alter table pronos.contest_rules    enable row level security;
alter table pronos.participants     enable row level security;
alter table pronos.rule_acceptances enable row level security;
alter table pronos.predictions      enable row level security;

-- Catalogue : membres d'un CSE où PRONOS est actif ; super-admin.
create policy competitions_select on pronos.competitions for select to authenticated
  using ((select platform_private.module_enabled('pronos')) or (select platform_private.is_platform_admin()));
create policy teams_select on pronos.teams for select to authenticated
  using ((select platform_private.module_enabled('pronos')) or (select platform_private.is_platform_admin()));
create policy stages_select on pronos.stages for select to authenticated
  using ((select platform_private.module_enabled('pronos')) or (select platform_private.is_platform_admin()));
create policy matches_select on pronos.matches for select to authenticated
  using ((select platform_private.module_enabled('pronos')) or (select platform_private.is_platform_admin()));

-- Concours : CSE de l'appelant avec PRONOS actif ; brouillon réservé aux admins du CSE.
create policy contests_select on pronos.contests for select to authenticated
  using ((pronos_private.in_my_org(org_id) and (status <> 'brouillon' or (select platform_private.is_org_admin())))
         or (select platform_private.is_platform_admin()));

-- Questions, choix, règlement : ceux d'un concours visible (sous-requête soumise à la RLS de contests).
create policy questions_select on pronos.questions for select to authenticated
  using ((pronos_private.in_my_org(org_id) and exists (select 1 from pronos.contests c where c.id = contest_id))
         or (select platform_private.is_platform_admin()));
create policy question_choices_select on pronos.question_choices for select to authenticated
  using ((pronos_private.in_my_org(org_id) and exists (select 1 from pronos.questions q where q.id = question_id))
         or (select platform_private.is_platform_admin()));
create policy contest_rules_select on pronos.contest_rules for select to authenticated
  using ((pronos_private.in_my_org(org_id) and exists (select 1 from pronos.contests c where c.id = contest_id))
         or (select platform_private.is_platform_admin()));

create policy participants_select on pronos.participants for select to authenticated
  using (pronos_private.in_my_org(org_id) or (select platform_private.is_platform_admin()));
create policy rule_acceptances_select on pronos.rule_acceptances for select to authenticated
  using (pronos_private.in_my_org(org_id) or (select platform_private.is_platform_admin()));

-- Pronostics : son propre contenu toujours ; celui des autres seulement une fois la
-- question RÉVÉLÉE (pas seulement close : un match reporté ne révèle rien), pour
-- TOUT LE MONDE (membres, admins du CSE, super-admin : décision P1).
-- Avant : seul le nombre est visible (pronos.question_prediction_counts).
create policy predictions_select on pronos.predictions for select to authenticated
  using ((pronos_private.in_my_org(org_id) or (select platform_private.is_platform_admin()))
         and (pronos_private.question_revealed(question_id)
              or exists (select 1 from pronos.participants p
                          where p.id = participant_id and p.user_id = (select auth.uid()))));
