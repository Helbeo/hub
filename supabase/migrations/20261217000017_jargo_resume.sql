-- =============================================================================
-- HUB — JARGO J2 — Migration 17 : résumé du CSE (mot de la veille, joueurs du jour,
-- comparaison aux autres) et badges (demande de Lucas du 07/12/2026, plan-j2.md)
-- -----------------------------------------------------------------------------
-- Aucune table, aucune colonne, aucune politique ne change : tout est calculé à partir
-- de jargo.games (parties du CSE) et de jargo_private.puzzles (mots du jour).
--
-- Une seule fonction appelée par l'écran : jargo.get_summary() (authenticated).
--   • today     : agrégats du jour pour le CSE de l'appelant (joueurs, terminées,
--                 trouvées, répartition 1 à 6 essais, perdues) et, si SA partie est
--                 finie, sa place parmi ceux qui ont trouvé et le % de joueurs qu'il bat ;
--   • yesterday : mêmes agrégats pour la veille, avec le mot de la veille (jour passé :
--                 déjà lisible par jargo.solution) ; null s'il n'y a pas eu de mot hier ;
--   • badges    : badges obtenus par l'appelant, avec leur nombre et leur dernier jour.
--
-- Confidentialité : seulement des comptes et des rangs, jamais un mot essayé, jamais
-- l'identité d'un autre joueur, jamais la solution du jour. Ces agrégats ne donnent
-- rien de plus que jargo.games, déjà lisible par les membres du CSE (statut, nombre
-- d'essais : migration 12). Toujours le CSE de l'appelant (current_org_id), module actif.
--
-- Badges (calculés, rien n'est stocké) :
--   premier       premier du CSE à trouver le mot du jour ;
--   un_coup       trouvé au premier essai ;
--   dernier_coup  trouvé au 6e et dernier essai ;
--   pas_trouve    mot pas trouvé en 6 essais ;
--   mieux_50      mieux que 50 % des joueurs du CSE ce jour-là ;
--   mieux_90      mieux que 90 % des joueurs du CSE ce jour-là ;
-- puis, validés par Lucas le 07/12/2026 :
--   deux_coups    trouvé en 2 essais ;
--   seul          seul du CSE à trouver le mot ce jour-là (au moins 2 autres joueurs ont fini) ;
--   leve_tot      trouvé avant 8 h (heure de Paris) ;
--   serie_3/7/30  3, 7, 30 jours d'affilée avec le mot trouvé (compté à chaque série qui
--                 atteint ce nombre de jours) ;
--   fidele_10/50/100  10, 50, 100 parties terminées.
-- « Mieux que » et « seul » : sur les jours PASSÉS seulement (résultat définitif).
-- « Mieux que » : au moins 3 autres joueurs ayant fini ; résultat = nombre d'essais, une
-- défaite compte 7 ; « mieux » = strictement moins d'essais.
-- Vérifié par supabase/tests/72_jargo_resume.test.sql.
-- =============================================================================

-- Score d'une partie terminée : nombre d'essais si trouvé, 7 si perdue, null en cours.
create function jargo_private.score(p_status text, p_attempts smallint)
returns integer
language sql
immutable
security definer
set search_path = ''
as $$
  select case p_status when 'gagnee' then p_attempts::integer when 'perdue' then 7 end
$$;

comment on function jargo_private.score(text, smallint) is
  'Résultat d''une partie terminée (essais si trouvé, 7 si perdue, null en cours). Interne.';

-- Agrégats d'un jour pour un CSE, et la position du joueur si sa partie est terminée.
create function jargo_private.day_summary(p_org uuid, p_day date, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with g as (
    select x.id, x.user_id, x.status, x.attempts, x.finished_at,
           jargo_private.score(x.status, x.attempts) as score
      from jargo.games x
     where x.org_id = p_org and x.day = p_day
  ),
  moi as (
    select * from g where g.user_id = p_user and g.score is not null
  ),
  autres as (
    select * from g where g.score is not null and g.user_id is distinct from p_user
  )
  select jsonb_build_object(
    'day', p_day,
    'players', (select count(*) from g),
    'finished', (select count(*) from g where g.score is not null),
    'found', (select count(*) from g where g.status = 'gagnee'),
    'lost', (select count(*) from g where g.status = 'perdue'),
    'distribution', (select jsonb_agg(d.n order by d.essais)
                       from (select e as essais, (select count(*) from g where g.status = 'gagnee' and g.attempts = e) as n
                               from generate_series(1, 6) e) d),
    'me', (select jsonb_build_object(
                    'rank', case when m.status = 'gagnee' then
                              (select count(*) from g where g.status = 'gagnee'
                                  and (g.finished_at, g.id) <= (m.finished_at, m.id)) end,
                    'others', (select count(*) from autres),
                    'better_than', case when (select count(*) from autres) > 0 then
                                     round(100.0 * (select count(*) from autres a where a.score > m.score)
                                                 / (select count(*) from autres))::integer end)
             from moi m))
$$;

comment on function jargo_private.day_summary(uuid, date, uuid) is
  'Agrégats d''un jour pour un CSE (comptes seulement) et position du joueur si sa partie est finie. Interne.';

-- Badges d'un joueur dans son CSE : [{code, count, last_day}].
create function jargo_private.badges(p_org uuid, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mes as (
    select g.puzzle_id, g.day, g.status, g.attempts, g.finished_at, jargo_private.score(g.status, g.attempts) as score
      from jargo.games g
     where g.org_id = p_org and g.user_id = p_user and g.status <> 'en_cours'
  ),
  premiers as (
    select distinct on (g.puzzle_id) g.puzzle_id, g.user_id
      from jargo.games g
     where g.org_id = p_org and g.status = 'gagnee'
     order by g.puzzle_id, g.finished_at, g.id
  ),
  rangs as (
    select m.day,
           (select count(*) from jargo.games o
             where o.org_id = p_org and o.puzzle_id = m.puzzle_id and o.status <> 'en_cours'
               and o.user_id is distinct from p_user) as autres,
           (select count(*) from jargo.games o
             where o.org_id = p_org and o.puzzle_id = m.puzzle_id and o.status <> 'en_cours'
               and o.user_id is distinct from p_user
               and jargo_private.score(o.status, o.attempts) > m.score) as battus
      from mes m
     where m.day < jargo_private.current_day()
  ),
  -- Séries : jours gagnés consécutifs (même « îlot » = même jour moins rang) ; k = jour de la série.
  victoires as (
    select m.day, m.day - (row_number() over (order by m.day))::integer as ilot
      from mes m
     where m.status = 'gagnee'
  ),
  series as (
    select v.day, row_number() over (partition by v.ilot order by v.day) as k from victoires v
  ),
  -- n-ième partie terminée.
  parties as (
    select m.day, row_number() over (order by m.day) as n from mes m
  ),
  obtenus as (
    select 'premier' as code, m.day from mes m join premiers p on p.puzzle_id = m.puzzle_id and p.user_id = p_user
    union all select 'un_coup', m.day from mes m where m.status = 'gagnee' and m.attempts = 1
    union all select 'dernier_coup', m.day from mes m where m.status = 'gagnee' and m.attempts = 6
    union all select 'pas_trouve', m.day from mes m where m.status = 'perdue'
    union all select 'mieux_50', r.day from rangs r where r.autres >= 3 and r.battus * 2 >= r.autres
    union all select 'mieux_90', r.day from rangs r where r.autres >= 3 and r.battus * 10 >= r.autres * 9
    union all select 'deux_coups', m.day from mes m where m.status = 'gagnee' and m.attempts = 2
    union all select 'seul', m.day from mes m
               where m.status = 'gagnee' and m.day < jargo_private.current_day()
                 and not exists (select 1 from jargo.games o
                                  where o.org_id = p_org and o.puzzle_id = m.puzzle_id and o.status = 'gagnee'
                                    and o.user_id is distinct from p_user)
                 and (select count(*) from jargo.games o
                       where o.org_id = p_org and o.puzzle_id = m.puzzle_id and o.status <> 'en_cours'
                         and o.user_id is distinct from p_user) >= 2
    union all select 'leve_tot', m.day from mes m
               where m.status = 'gagnee' and (m.finished_at at time zone 'Europe/Paris')::time < time '08:00'
    union all select 'serie_' || s.k, s.day from series s where s.k in (3, 7, 30)
    union all select 'fidele_' || p.n, p.day from parties p where p.n in (10, 50, 100)
  )
  select coalesce(jsonb_agg(jsonb_build_object('code', b.code, 'count', b.n, 'last_day', b.dernier) order by b.code), '[]'::jsonb)
    from (select o.code, count(*) as n, max(o.day) as dernier from obtenus o group by o.code) b
$$;

comment on function jargo_private.badges(uuid, uuid) is
  'Badges d''un joueur dans son CSE (calculés à partir des parties, rien n''est stocké). Interne.';

-- -----------------------------------------------------------------------------
-- Fonction appelée par l'écran (authenticated)
-- -----------------------------------------------------------------------------
create function jargo.get_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_org  uuid := platform_private.current_org_id();
  v_day  date := jargo_private.current_day();
begin
  if v_user is null or v_org is null then
    raise exception 'Accès refusé.';
  end if;
  if not platform_private.module_enabled('jargo') then
    raise exception 'Module indisponible.';
  end if;
  return jsonb_build_object(
    'today', jargo_private.day_summary(v_org, v_day, v_user),
    'yesterday', (select jargo_private.day_summary(v_org, p.day, v_user) || jsonb_build_object('solution', p.solution)
                    from jargo_private.puzzles p
                   where p.org_id = v_org and p.day = v_day - 1),
    'badges', jargo_private.badges(v_org, v_user));
end
$$;

comment on function jargo.get_summary() is
  'Membre : agrégats du jour et de la veille pour son CSE (mot de la veille compris), sa position, ses badges.';

-- -----------------------------------------------------------------------------
-- Droits : seule get_summary est appelable ; les fonctions internes ne le sont pas.
-- -----------------------------------------------------------------------------
revoke execute on function
  jargo_private.score(text, smallint),
  jargo_private.day_summary(uuid, date, uuid),
  jargo_private.badges(uuid, uuid),
  jargo.get_summary()
from public, anon, authenticated, service_role;

grant execute on function jargo.get_summary() to authenticated;
