-- =============================================================================
-- HUB — JARGO J1 — Migration 12 : module JARGO (mot du jour à deviner, type Wordle)
-- -----------------------------------------------------------------------------
-- Deuxième module natif du HUB, sur le modèle de PRONOS (migration 9). Aucune
-- authentification, aucun CSE, aucun rôle propres à JARGO : tout vient du socle
-- (platform.memberships, org_modules). Modèle et décisions : docs/phases/plan-j1.md.
--
-- Règles du jeu (hypothèses J1, à confirmer par Lucas : plan-j1.md) :
--   • un mot de 5 lettres par jour et par CSE, le même pour tous les membres du CSE ;
--     le « jour » est celui de Paris (minuit heure de Paris) ;
--   • 6 essais ; chaque essai est un mot du dictionnaire, en majuscules sans accents
--     (la saisie est normalisée : « élève » → « ELEVE ») ;
--   • réponse lettre par lettre : 2 = bien placée, 1 = présente ailleurs, 0 = absente
--     (lettres en double comptées comme dans Wordle) ;
--   • une partie commencée un jour se joue ce jour-là seulement.
--
-- Deux schémas :
--   • jargo (exposé par l'API) : parties (games) et essais (guesses), avec org_id ;
--     lecture seule pour authenticated ; écritures par fonctions security definer.
--   • jargo_private (jamais exposé) : dictionnaire (words), mots du jour par CSE
--     (puzzles : contient la SOLUTION, donc aucun droit pour personne), aides RLS et
--     fonctions internes.
--
-- Double verrou (comme le socle et PRONOS) :
--   1. Droits SQL : anon n'a rien ; authenticated LIT les parties et les essais ;
--      aucune écriture directe pour personne ; aucun accès aux tables de jargo_private.
--   2. RLS : CSE de l'appelant ET module JARGO actif (non suspendu) ; super-admin :
--      tout (comme le socle), SAUF les mots essayés par les autres pendant la journée.
-- La solution du jour n'est lisible par personne avant la fin de SA partie : elle
-- n'est renvoyée que par jargo.get_today / jargo.submit_guess une fois la partie
-- terminée, et par jargo.solution pour un jour passé.
-- Départ d'un membre : ses parties restent (statistiques du CSE), anonymisées.
-- Vérifié par supabase/tests/70_jargo.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Catalogue des modules du socle
-- -----------------------------------------------------------------------------
insert into platform.modules (code, name) values ('jargo', 'Jargo');

-- -----------------------------------------------------------------------------
-- 2. Schémas
-- -----------------------------------------------------------------------------
create schema jargo;
comment on schema jargo is
  'Module JARGO : mot du jour à deviner. Exposé par l''API ; GRANT explicites ; RLS sur toutes les tables.';

-- Aide RLS et tables internes : jamais exposé par l'API (scripts/check-exposed-schemas.mjs).
create schema jargo_private;
comment on schema jargo_private is
  'Dictionnaire, mots du jour (solutions), fonctions d''aide RLS et internes du module JARGO. Jamais exposé par l''API.';

grant usage on schema jargo to authenticated, service_role;
grant usage on schema jargo_private to authenticated;

alter default privileges for role postgres in schema jargo revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema jargo revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema jargo revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema jargo_private revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema jargo_private revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema jargo_private revoke execute on functions from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Dictionnaire (commun à tous les CSE, interne)
-- -----------------------------------------------------------------------------
-- Mots acceptés comme essais ; is_solution = peut être tiré comme mot du jour.
-- Majuscules sans accents, 5 lettres. Liste de départ courte (mots courants) :
-- le dictionnaire complet est une décision ouverte (plan-j1.md).
create table jargo_private.words (
  word        text primary key check (word ~ '^[A-Z]{5}$'),
  is_solution boolean not null default true
);

comment on table jargo_private.words is
  'Dictionnaire de JARGO : essais acceptés ; is_solution = peut être mot du jour. Commun à tous les CSE ; aucun droit pour les rôles de l''API.';

insert into jargo_private.words (word) values
  ('ABRIS'), ('ACIER'), ('ADIEU'), ('AGENT'), ('AIDER'), ('AIMER'), ('AJOUT'), ('ALBUM'), ('ALLER'), ('AMBRE'),
  ('AMOUR'), ('ANGLE'), ('ANNEE'), ('APPEL'), ('ARBRE'), ('ARENE'), ('ARMEE'), ('AROME'), ('ASTRE'), ('ATLAS'),
  ('ATOUT'), ('AVION'), ('AVRIL'), ('BADGE'), ('BAGUE'), ('BALAI'), ('BALLE'), ('BANAL'), ('BANDE'), ('BANJO'),
  ('BARBE'), ('BARON'), ('BASSE'), ('BATON'), ('BELLE'), ('BETON'), ('BIJOU'), ('BILAN'), ('BILLE'), ('BLANC'),
  ('BLEUE'), ('BLOND'), ('BOIRE'), ('BOITE'), ('BONUS'), ('BORNE'), ('BOULE'), ('BRAVE'), ('BREVE'), ('BRIDE'),
  ('BRISE'), ('BRUIT'), ('BRUME'), ('CABLE'), ('CACAO'), ('CADRE'), ('CALME'), ('CANAL'), ('CANOT'), ('CAPOT'),
  ('CARTE'), ('CASSE'), ('CAUSE'), ('CEDRE'), ('CHAIR'), ('CHAMP'), ('CHANT'), ('CHAOS'), ('CHAUD'), ('CHIEN'),
  ('CHOIX'), ('CHOSE'), ('CIBLE'), ('CIDRE'), ('CITER'), ('CLAIR'), ('CLOWN'), ('COMTE'), ('CONTE'), ('CORDE'),
  ('CORPS'), ('COTON'), ('COUDE'), ('COURS'), ('COURT'), ('CRABE'), ('CRAIE'), ('CREME'), ('CRISE'), ('CROIX'),
  ('CUIRE'), ('CYCLE'), ('DANSE'), ('DEBUT'), ('DELTA'), ('DEPOT'), ('DESIR'), ('DEVIS'), ('DIGUE'), ('DINER'),
  ('DIVAN'), ('DOIGT'), ('DOUCE'), ('DOUZE'), ('DRAME'), ('DROIT'), ('DROLE'), ('DUVET'), ('ECHEC'), ('ECRAN'),
  ('EFFET'), ('ELEVE'), ('EMAIL'), ('ENVOI'), ('EPICE'), ('ESSAI'), ('ETAGE'), ('ETUDE'), ('EXACT'), ('EXTRA'),
  ('FABLE'), ('FAIRE'), ('FERME'), ('FETES'), ('FIBRE'), ('FICHE'), ('FIERE'), ('FILLE'), ('FINAL'), ('FLEUR'),
  ('FLOTS'), ('FOIRE'), ('FORCE'), ('FORET'), ('FORME'), ('FORUM'), ('FOULE'), ('FRAIS'), ('FRANC'), ('FRERE'),
  ('FRUIT'), ('GALET'), ('GAMME'), ('GARDE'), ('GENRE'), ('GESTE'), ('GIVRE'), ('GLACE'), ('GLOBE'), ('GOMME'),
  ('GORGE'), ('GOUTS'), ('GRAIN'), ('GRAND'), ('GRAVE'), ('GREVE'), ('GUIDE'), ('HAMAC'), ('HERBE'), ('HEROS'),
  ('HIVER'), ('HOMME'), ('HONTE'), ('HOTEL'), ('HUILE'), ('IDEAL'), ('IMAGE'), ('INDEX'), ('JAUNE'), ('JOUER'),
  ('JOUET'), ('JUGER'), ('JUPES'), ('JUSTE'), ('KAYAK'), ('LAINE'), ('LAMPE'), ('LANCE'), ('LAPIN'), ('LARGE'),
  ('LASER'), ('LATTE'), ('LECON'), ('LEGER'), ('LIBRE'), ('LIEUX'), ('LIGNE'), ('LIMON'), ('LINGE'), ('LISTE'),
  ('LITRE'), ('LIVRE'), ('LOCAL'), ('LOGER'), ('LOUPE'), ('LUNDI'), ('LUTIN'), ('MACON'), ('MAGIE'), ('MAIRE'),
  ('MAJOR'), ('MARGE'), ('MARIN'), ('MASSE'), ('MATCH'), ('MEDIA'), ('MELON'), ('MERCI'), ('METRO'), ('MIEUX'),
  ('MONDE'), ('MORAL'), ('MOTIF'), ('MOTOS'), ('MOULE'), ('MOYEN'), ('MUSEE'), ('NAGER'), ('NEIGE'), ('NOBLE'),
  ('NOEUD'), ('NOIRE'), ('NOTES'), ('NUAGE'), ('OCEAN'), ('OLIVE'), ('OMBRE'), ('ONCLE'), ('ONGLE'), ('OPERA'),
  ('ORAGE'), ('ORDRE'), ('ORGUE'), ('OUTIL'), ('PAGES'), ('PAIRE'), ('PALME'), ('PANDA'), ('PANEL'), ('PARMI'),
  ('PARTI'), ('PATTE'), ('PAUSE'), ('PECHE'), ('PEINE'), ('PELLE'), ('PENTE'), ('PERLE'), ('PETIT'), ('PHARE'),
  ('PHOTO'), ('PIANO'), ('PIECE'), ('PINCE'), ('PISTE'), ('PIZZA'), ('PLAGE'), ('PLANS'), ('PLATS'), ('PLEIN'),
  ('PLUIE'), ('PLUME'), ('POCHE'), ('POELE'), ('POEME'), ('POIRE'), ('POMME'), ('PONEY'), ('PORTE'), ('POSTE'),
  ('POUCE'), ('POULE'), ('PRIME'), ('PRISE'), ('PUNCH'), ('QUART'), ('QUETE'), ('QUEUE'), ('RADAR'), ('RADIO'),
  ('RAMER'), ('RANGE'), ('RAYON'), ('REGLE'), ('REINE'), ('REPAS'), ('REVER'), ('RICHE'), ('RIVAL'), ('ROBOT'),
  ('ROCHE'), ('ROMAN'), ('RONDE'), ('ROUGE'), ('ROUTE'), ('RUCHE'), ('RUGBY'), ('SABLE'), ('SALLE'), ('SALON'),
  ('SALUT'), ('SAUCE'), ('SAUGE'), ('SAULE'), ('SCENE'), ('SEIZE'), ('SELLE'), ('SIGNE'), ('SIROP'), ('SKIER'),
  ('SOLDE'), ('SOMME'), ('SONDE'), ('SORTE'), ('SOUPE'), ('SPORT'), ('STADE'), ('STAGE'), ('STYLO'), ('SUCRE'),
  ('SUITE'), ('SUJET'), ('SUPER'), ('TABLE'), ('TACHE'), ('TAPIS'), ('TARTE'), ('TASSE'), ('TEMPS'), ('TENIR'),
  ('TENTE'), ('TERRE'), ('TEXTE'), ('THEME'), ('TIGRE'), ('TITRE'), ('TOILE'), ('TOMBE'), ('TORSE'), ('TOTAL'),
  ('TRAIN'), ('TRAIT'), ('TREVE'), ('TRIBU'), ('TUBES'), ('USAGE'), ('USINE'), ('UTILE'), ('VAGUE'), ('VALSE'),
  ('VASTE'), ('VEINE'), ('VELOS'), ('VENTE'), ('VERBE'), ('VERRE'), ('VERTE'), ('VIDEO'), ('VIGNE'), ('VILLE'),
  ('VIRUS'), ('VITRE'), ('VIVRE'), ('VOILE'), ('VOTRE'), ('WAGON'), ('YACHT'), ('ZEBRE'), ('ZESTE');

-- -----------------------------------------------------------------------------
-- 4. Mot du jour d'un CSE (interne : contient la solution)
-- -----------------------------------------------------------------------------
-- Tiré au hasard à la première demande du jour (jargo.get_today ou submit_guess),
-- parmi les mots solutions non tirés par ce CSE depuis un an.
create table jargo_private.puzzles (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references platform.organizations (id) on delete cascade,
  day        date not null,
  solution   text not null references jargo_private.words (word),
  created_at timestamptz not null default now(),
  unique (org_id, day),
  unique (id, org_id, day)
);

create index puzzles_solution_idx on jargo_private.puzzles (solution);

comment on table jargo_private.puzzles is
  'Mot du jour d''un CSE (jour de Paris). Contient la solution : aucun droit pour les rôles de l''API, lu par les fonctions de jargo seulement.';

-- -----------------------------------------------------------------------------
-- 5. Parties et essais (données d'un CSE)
-- -----------------------------------------------------------------------------
-- Une partie par membre et par mot du jour. Départ du CSE (memberships supprimée) :
-- user_id passe à null (irréversible) ; la partie, son org_id et ses essais restent.
create table jargo.games (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  puzzle_id   uuid not null,
  day         date not null,
  user_id     uuid,
  status      text not null default 'en_cours' check (status in ('en_cours', 'gagnee', 'perdue')),
  attempts    smallint not null default 0 check (attempts between 0 and 6),
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  unique (puzzle_id, user_id),
  unique (id, org_id),
  foreign key (puzzle_id, org_id, day) references jargo_private.puzzles (id, org_id, day) on delete cascade,
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete set null (user_id),
  check ((status = 'en_cours') = (finished_at is null)),
  check (status <> 'perdue' or attempts = 6),
  check (status <> 'gagnee' or attempts >= 1)
);

create index games_org_day_idx on jargo.games (org_id, day);
create index games_puzzle_idx on jargo.games (puzzle_id, org_id, day);
create index games_user_idx on jargo.games (org_id, user_id);

comment on table jargo.games is
  'Partie d''un membre sur le mot du jour de son CSE. Écrite uniquement par jargo.submit_guess. '
  'user_id null = ancien membre (anonymisé à son départ).';

-- Essai : le mot proposé et la réponse lettre par lettre (2 bien placée, 1 ailleurs, 0 absente).
create table jargo.guesses (
  game_id    uuid not null,
  org_id     uuid not null,
  position   smallint not null check (position between 1 and 6),
  word       text not null check (word ~ '^[A-Z]{5}$'),
  feedback   text not null check (feedback ~ '^[012]{5}$'),
  created_at timestamptz not null default now(),
  primary key (game_id, position),
  foreign key (game_id, org_id) references jargo.games (id, org_id) on delete cascade
);

create index guesses_game_org_idx on jargo.guesses (game_id, org_id);

comment on table jargo.guesses is
  'Essais d''une partie. Écrits uniquement par jargo.submit_guess. '
  'Mots essayés par les autres invisibles tant que sa propre partie du jour n''est pas terminée (et pour le super-admin, jusqu''au lendemain).';

-- -----------------------------------------------------------------------------
-- 6. Aide RLS et fonctions internes (jargo_private, security definer)
-- -----------------------------------------------------------------------------
-- Jour de jeu courant : date à Paris.
create function jargo_private.current_day()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone 'Europe/Paris')::date
$$;

comment on function jargo_private.current_day() is 'Jour de jeu courant (date à Paris). Aide RLS.';

-- Vrai si JARGO est actif pour le CSE de l'appelant et que la ligne est de ce CSE.
create function jargo_private.in_my_org(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org is not null
     and p_org = platform_private.current_org_id()
     and platform_private.module_enabled('jargo')
$$;

comment on function jargo_private.in_my_org(uuid) is
  'Vrai si la ligne est du CSE de l''appelant et que JARGO y est actif (non suspendu). Aide RLS.';

-- Mots essayés dans une partie : visibles de son joueur ; des autres une fois sa propre
-- partie sur le même mot terminée ; de tous à partir du lendemain.
create function jargo_private.guesses_visible(p_game uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select g.user_id = auth.uid()
        or g.day < jargo_private.current_day()
        or exists (select 1 from jargo.games mine
                    where mine.puzzle_id = g.puzzle_id and mine.user_id = auth.uid() and mine.status <> 'en_cours')
      from jargo.games g
     where g.id = p_game), false)
$$;

comment on function jargo_private.guesses_visible(uuid) is
  'Vrai si l''appelant peut voir les mots essayés dans cette partie (la sienne, sa propre partie du jour terminée, ou jour passé). Aide RLS.';

-- Normalisation d'une saisie : majuscules, sans accents ni espaces autour.
create function jargo_private.normalize(p_word text)
returns text
language sql
immutable
security definer
set search_path = ''
as $$
  select upper(translate(btrim(coalesce(p_word, '')),
                         'àâäáãçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŸ',
                         'aaaaaceeeeiiiinooooouuuuyyAAAAACEEEEIIIINOOOOOUUUUYY'))
$$;

comment on function jargo_private.normalize(text) is 'Saisie normalisée : majuscules sans accents. Interne.';

-- Réponse lettre par lettre : 2 bien placée, 1 présente ailleurs, 0 absente.
-- Lettres en double : d'abord les bien placées, puis chaque lettre restante de la
-- solution ne sert qu'une fois (de gauche à droite).
create function jargo_private.feedback(p_guess text, p_solution text)
returns text
language plpgsql
immutable
security definer
set search_path = ''
as $$
declare
  v_res  text[] := array['0', '0', '0', '0', '0'];
  v_pool text := '';
  v_pos  integer;
begin
  for i in 1..5 loop
    if substr(p_guess, i, 1) = substr(p_solution, i, 1) then
      v_res[i] := '2';
    else
      v_pool := v_pool || substr(p_solution, i, 1);
    end if;
  end loop;
  for i in 1..5 loop
    if v_res[i] <> '2' then
      v_pos := strpos(v_pool, substr(p_guess, i, 1));
      if v_pos > 0 then
        v_res[i] := '1';
        v_pool := overlay(v_pool placing '' from v_pos for 1);
      end if;
    end if;
  end loop;
  return array_to_string(v_res, '');
end
$$;

comment on function jargo_private.feedback(text, text) is 'Réponse d''un essai (2 bien placée, 1 ailleurs, 0 absente). Interne.';

-- Mot du jour du CSE : créé au premier appel du jour (deux appels simultanés : un seul tirage).
create function jargo_private.ensure_puzzle(p_org uuid, p_day date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid; v_word text;
begin
  select p.id into v_id from jargo_private.puzzles p where p.org_id = p_org and p.day = p_day;
  if v_id is not null then
    return v_id;
  end if;
  select w.word into v_word from jargo_private.words w
   where w.is_solution
     and not exists (select 1 from jargo_private.puzzles p
                      where p.org_id = p_org and p.solution = w.word and p.day > p_day - 365)
   order by random() limit 1;
  if v_word is null then
    select w.word into v_word from jargo_private.words w where w.is_solution order by random() limit 1;
  end if;
  if v_word is null then
    raise exception 'Aucun mot disponible.';
  end if;
  insert into jargo_private.puzzles (org_id, day, solution) values (p_org, p_day, v_word)
  on conflict (org_id, day) do nothing;
  select p.id into v_id from jargo_private.puzzles p where p.org_id = p_org and p.day = p_day;
  return v_id;
end
$$;

comment on function jargo_private.ensure_puzzle(uuid, date) is
  'Mot du jour d''un CSE, tiré au hasard au premier appel (pas deux fois le même mot en un an si possible). Interne.';

-- État de la partie du jour d'un membre, tel que l'écran l'affiche.
-- La solution n'y figure que si la partie est terminée.
-- volatile (pas stable) : doit voir le mot du jour que ensure_puzzle vient de créer
-- dans la même instruction (get_today).
create function jargo_private.state(p_puzzle uuid, p_user uuid)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'day', p.day,
    'word_length', 5,
    'max_attempts', 6,
    'status', coalesce(g.status, 'a_jouer'),
    'attempts', coalesce(g.attempts, 0),
    'guesses', coalesce((select jsonb_agg(jsonb_build_object('word', x.word, 'feedback', x.feedback) order by x.position)
                           from jargo.guesses x where x.game_id = g.id), '[]'::jsonb),
    'solution', case when g.status in ('gagnee', 'perdue') then p.solution end)
    from jargo_private.puzzles p
    left join jargo.games g on g.puzzle_id = p.id and g.user_id = p_user
   where p.id = p_puzzle
$$;

comment on function jargo_private.state(uuid, uuid) is
  'État de la partie du jour d''un membre (solution seulement si terminée). Interne.';

-- -----------------------------------------------------------------------------
-- 7. Fonctions appelées par l'écran (authenticated)
-- -----------------------------------------------------------------------------
-- Partie du jour de l'appelant (crée le mot du jour du CSE s'il n'existe pas encore,
-- pas la partie : elle commence au premier essai).
create function jargo.get_today()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_org  uuid := platform_private.current_org_id();
begin
  if v_user is null or v_org is null then
    raise exception 'Accès refusé.';
  end if;
  if not platform_private.module_enabled('jargo') then
    raise exception 'Module indisponible.';
  end if;
  return jargo_private.state(jargo_private.ensure_puzzle(v_org, jargo_private.current_day()), v_user);
end
$$;

comment on function jargo.get_today() is
  'Membre : état de sa partie du jour (a_jouer, en_cours, gagnee, perdue ; essais ; solution si terminée).';

-- Proposer un mot pour le mot du jour. Contrôles côté serveur : CSE, module actif,
-- partie non terminée, 5 lettres, mot du dictionnaire. Un mot refusé ne compte pas
-- comme essai. Renvoie l'état de la partie après l'essai.
create function jargo.submit_guess(p_word text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user   uuid := auth.uid();
  v_org    uuid := platform_private.current_org_id();
  v_day    date := jargo_private.current_day();
  v_word   text := jargo_private.normalize(p_word);
  v_puzzle jargo_private.puzzles%rowtype;
  v_game   jargo.games%rowtype;
  v_fb     text;
begin
  if v_user is null or v_org is null then
    raise exception 'Accès refusé.';
  end if;
  if not platform_private.module_enabled('jargo') then
    raise exception 'Module indisponible.';
  end if;
  if v_word !~ '^[A-Z]{5}$' then
    raise exception 'Mot de 5 lettres attendu.';
  end if;
  if not exists (select 1 from jargo_private.words w where w.word = v_word) then
    raise exception 'Mot inconnu.';
  end if;

  select * into v_puzzle from jargo_private.puzzles p where p.id = jargo_private.ensure_puzzle(v_org, v_day);

  -- Partie du jour : créée au premier essai ; verrouillée pour que deux essais
  -- simultanés passent l'un après l'autre.
  insert into jargo.games (org_id, puzzle_id, day, user_id)
  values (v_org, v_puzzle.id, v_day, v_user)
  on conflict (puzzle_id, user_id) do nothing;
  select * into v_game from jargo.games g where g.puzzle_id = v_puzzle.id and g.user_id = v_user for update;

  if v_game.status <> 'en_cours' then
    raise exception 'Partie terminée.';
  end if;

  v_fb := jargo_private.feedback(v_word, v_puzzle.solution);
  insert into jargo.guesses (game_id, org_id, position, word, feedback)
  values (v_game.id, v_org, v_game.attempts + 1, v_word, v_fb);

  update jargo.games g
     set attempts = g.attempts + 1,
         status = case when v_fb = '22222' then 'gagnee'
                       when g.attempts + 1 >= 6 then 'perdue'
                       else 'en_cours' end,
         finished_at = case when v_fb = '22222' or g.attempts + 1 >= 6 then now() end
   where g.id = v_game.id;

  return jargo_private.state(v_puzzle.id, v_user);
end
$$;

comment on function jargo.submit_guess(text) is
  'Membre : propose un mot pour le mot du jour de son CSE (contrôles côté serveur). Renvoie l''état de la partie.';

-- Solution d'un jour PASSÉ pour le CSE de l'appelant (historique) ; null sinon.
create function jargo.solution(p_day date)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.solution
    from jargo_private.puzzles p
   where p.day = p_day
     and p_day < jargo_private.current_day()
     and jargo_private.in_my_org(p.org_id)
$$;

comment on function jargo.solution(date) is
  'Membre : solution d''un jour passé pour son CSE (jamais celle du jour).';

-- -----------------------------------------------------------------------------
-- 8. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
revoke all on all tables in schema jargo, jargo_private from public, anon, authenticated, service_role;
revoke execute on all functions in schema jargo, jargo_private from public, anon, authenticated, service_role;

grant select on jargo.games, jargo.guesses to authenticated;

grant execute on function
  jargo_private.current_day(),
  jargo_private.in_my_org(uuid),
  jargo_private.guesses_visible(uuid)
to authenticated;
grant execute on function
  jargo.get_today(),
  jargo.submit_guess(text),
  jargo.solution(date)
to authenticated;

-- -----------------------------------------------------------------------------
-- 9. Politiques RLS (second verrou) : lecture seulement
-- -----------------------------------------------------------------------------
alter table jargo_private.words   enable row level security;
alter table jargo_private.puzzles enable row level security;
alter table jargo.games           enable row level security;
alter table jargo.guesses         enable row level security;
-- jargo_private.words et puzzles : aucune politique (aucun droit non plus).

-- Parties : celles du CSE de l'appelant (statut, nombre d'essais : base d'un futur
-- classement) ; super-admin : tout (comme le socle).
create policy games_select on jargo.games for select to authenticated
  using (jargo_private.in_my_org(org_id) or (select platform_private.is_platform_admin()));

-- Essais : ceux de sa partie ; ceux des autres une fois sa propre partie du jour
-- terminée, ou le lendemain (pas d'aide pendant la partie, super-admin compris).
create policy guesses_select on jargo.guesses for select to authenticated
  using ((jargo_private.in_my_org(org_id) or (select platform_private.is_platform_admin()))
         and jargo_private.guesses_visible(game_id));
