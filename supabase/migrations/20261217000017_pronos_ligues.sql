-- =============================================================================
-- HUB — PRONOS P8 — Migration 17 : mini-ligues privées entre collègues
-- -----------------------------------------------------------------------------
-- Plan et décisions : docs/phases/plan-p8.md.
--
-- Décision de Lucas (07/12/2026) : une ligue est gérée par l'admin du CSE, de sa
-- création à sa réinitialisation ; il est le seul à avoir la main dessus.
--   • une ligue appartient à UN concours du CSE ; son classement reprend les points
--     du concours (mêmes points, même départage), limité à ses membres ;
--   • l'admin crée la ligue (un nom), y ajoute des participants du concours (pas de
--     code à partager), en retire, la renomme, la supprime ;
--   • réinitialisation (décision de Lucas, 07/12) : remet les points de la ligue à
--     zéro. La ligue ne compte alors que les questions qui se verrouillent ensuite
--     (coup d'envoi, ou date limite d'une question libre). Le classement du concours
--     ne change pas, les membres restent ;
--   • les salariés voient seulement les ligues dont ils sont membres ;
--   • 200 membres au plus par ligue, 100 ligues au plus par concours.
--
-- Isolation : org_id sur les deux tables, FK composites (ligue → concours du CSE,
-- membre → participant du MÊME concours), RLS en double verrou, écritures uniquement
-- par les fonctions admin ci-dessous (security definer, search_path vide, admin du
-- CSE vérifié dedans par pronos_private.admin_org/admin_contest).
-- Vérifié par supabase/tests/65_pronos_ligues.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
create table pronos.leagues (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null,
  contest_id uuid not null,
  name       text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  -- Dernière remise à zéro (null = jamais) : seules comptent les questions verrouillées après.
  points_since timestamptz,
  created_at timestamptz not null default now(),
  unique (id, contest_id, org_id),
  foreign key (contest_id, org_id) references pronos.contests (id, org_id) on delete cascade
);

create index leagues_contest_org_idx on pronos.leagues (contest_id, org_id);

comment on table pronos.leagues is
  'Mini-ligue d''un concours (P8), gérée par l''admin du CSE. Classement = points du concours limités aux membres.';

create table pronos.league_members (
  league_id      uuid not null,
  participant_id uuid not null,
  contest_id     uuid not null,
  org_id         uuid not null,
  added_at       timestamptz not null default now(),
  primary key (league_id, participant_id),
  foreign key (league_id, contest_id, org_id) references pronos.leagues (id, contest_id, org_id) on delete cascade,
  foreign key (participant_id, contest_id) references pronos.participants (id, contest_id) on delete cascade
);

create index league_members_participant_idx on pronos.league_members (participant_id, contest_id);
create index league_members_org_idx on pronos.league_members (org_id, league_id);

comment on table pronos.league_members is
  'Membres d''une mini-ligue : participants du MÊME concours (FK composite). Écrite par les fonctions admin seulement.';

-- -----------------------------------------------------------------------------
-- 2. Aides internes
-- -----------------------------------------------------------------------------
-- Aide RLS : l'appelant est membre de la ligue (par son participant), dans son CSE.
-- security definer : lit league_members sans repasser par sa propre politique.
create function pronos_private.is_league_member(p_league uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from pronos.league_members lm
      join pronos.participants p on p.id = lm.participant_id
     where lm.league_id = p_league
       and p.user_id = auth.uid()
       and pronos_private.in_my_org(lm.org_id))
$$;

comment on function pronos_private.is_league_member(uuid) is
  'Vrai si l''appelant est membre de la ligue, dans son CSE, PRONOS actif. Aide RLS.';

-- Nom d'une ligue : espaces de bord retirés, 1 à 60 caractères.
create function pronos_private.league_name(p_name text)
returns text
language plpgsql
immutable
security definer
set search_path = ''
as $$
declare v_name text := btrim(coalesce(p_name, ''));
begin
  if char_length(v_name) not between 1 and 60 then
    raise exception 'Nom de ligue : 1 à 60 caractères.';
  end if;
  return v_name;
end
$$;

-- Ligue du CSE de l'appelant (admin vérifié), verrouillée pour la durée de l'action.
create function pronos_private.admin_league(p_league uuid)
returns pronos.leagues
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := pronos_private.admin_org();
  v_l   pronos.leagues%rowtype;
begin
  select * into v_l from pronos.leagues l where l.id = p_league and l.org_id = v_org for update;
  if not found then
    raise exception 'Ligue introuvable.';
  end if;
  return v_l;
end
$$;

-- -----------------------------------------------------------------------------
-- 3. Fonctions admin (authenticated, admin du CSE vérifié dedans)
-- -----------------------------------------------------------------------------
create function pronos.create_league(p_contest uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c    pronos.contests%rowtype := pronos_private.admin_contest(p_contest);
  v_name text := pronos_private.league_name(p_name);
  v_id   uuid;
begin
  if v_c.status = 'termine' then
    raise exception 'Concours terminé.';
  end if;
  if (select count(*) from pronos.leagues l where l.contest_id = v_c.id) >= 100 then
    raise exception 'Ce concours a déjà 100 ligues (maximum).';
  end if;
  insert into pronos.leagues (org_id, contest_id, name)
  values (v_c.org_id, v_c.id, v_name)
  returning id into v_id;
  perform platform_private.audit(v_c.org_id, 'pronos_create_league', jsonb_build_object(
    'league_id', v_id, 'contest_id', v_c.id, 'name', v_name));
  return v_id;
end
$$;

comment on function pronos.create_league(uuid, text) is 'Admin du CSE : crée une mini-ligue dans un concours de son CSE.';

create function pronos.rename_league(p_league uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l    pronos.leagues%rowtype := pronos_private.admin_league(p_league);
  v_name text := pronos_private.league_name(p_name);
begin
  update pronos.leagues l set name = v_name where l.id = v_l.id;
  perform platform_private.audit(v_l.org_id, 'pronos_rename_league', jsonb_build_object(
    'league_id', v_l.id, 'contest_id', v_l.contest_id, 'name', v_name, 'previous', v_l.name));
end
$$;

comment on function pronos.rename_league(uuid, text) is 'Admin du CSE : renomme une ligue.';

-- Ajoute des participants actifs (non exclus, non anonymisés) du concours de la ligue.
-- Un participant déjà membre est ignoré. Renvoie le nombre de membres ajoutés.
create function pronos.add_league_members(p_league uuid, p_participants uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l     pronos.leagues%rowtype := pronos_private.admin_league(p_league);
  v_ids   uuid[] := array(select distinct x from unnest(coalesce(p_participants, '{}'::uuid[])) x where x is not null);
  v_count integer;
begin
  if cardinality(v_ids) = 0 then
    raise exception 'Choisissez au moins un participant.';
  end if;
  if exists (select 1 from unnest(v_ids) x
              where not exists (select 1 from pronos.participants p
                                 where p.id = x and p.contest_id = v_l.contest_id
                                   and p.excluded_at is null and p.user_id is not null)) then
    raise exception 'Participant introuvable dans ce concours.';
  end if;

  insert into pronos.league_members (league_id, participant_id, contest_id, org_id)
  select v_l.id, x, v_l.contest_id, v_l.org_id from unnest(v_ids) x
  on conflict (league_id, participant_id) do nothing;
  get diagnostics v_count = row_count;

  if (select count(*) from pronos.league_members lm where lm.league_id = v_l.id) > 200 then
    raise exception 'Une ligue compte au plus 200 membres.';
  end if;
  if v_count > 0 then
    perform platform_private.audit(v_l.org_id, 'pronos_add_league_members', jsonb_build_object(
      'league_id', v_l.id, 'contest_id', v_l.contest_id, 'added', v_count));
  end if;
  return v_count;
end
$$;

comment on function pronos.add_league_members(uuid, uuid[]) is
  'Admin du CSE : ajoute des participants actifs du concours à une ligue (200 membres au plus).';

create function pronos.remove_league_member(p_league uuid, p_participant uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l pronos.leagues%rowtype := pronos_private.admin_league(p_league);
begin
  delete from pronos.league_members lm where lm.league_id = v_l.id and lm.participant_id = p_participant;
  if not found then
    raise exception 'Membre introuvable.';
  end if;
  perform platform_private.audit(v_l.org_id, 'pronos_remove_league_member', jsonb_build_object(
    'league_id', v_l.id, 'contest_id', v_l.contest_id, 'participant_id', p_participant));
end
$$;

comment on function pronos.remove_league_member(uuid, uuid) is 'Admin du CSE : retire un membre d''une ligue.';

create function pronos.delete_league(p_league uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l pronos.leagues%rowtype := pronos_private.admin_league(p_league);
begin
  delete from pronos.leagues l where l.id = v_l.id;
  perform platform_private.audit(v_l.org_id, 'pronos_delete_league', jsonb_build_object(
    'league_id', v_l.id, 'contest_id', v_l.contest_id, 'name', v_l.name));
end
$$;

-- Remise à zéro des points de la ligue (le classement du concours ne change pas).
create function pronos.reset_league(p_league uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l pronos.leagues%rowtype := pronos_private.admin_league(p_league);
begin
  update pronos.leagues l set points_since = now() where l.id = v_l.id;
  perform platform_private.audit(v_l.org_id, 'pronos_reset_league', jsonb_build_object(
    'league_id', v_l.id, 'contest_id', v_l.contest_id, 'previous', v_l.points_since));
end
$$;

comment on function pronos.reset_league(uuid) is
  'Admin du CSE : remet les points de la ligue à zéro (seules comptent ensuite les questions verrouillées après).';

-- -----------------------------------------------------------------------------
-- 4. Classement d'une ligue (lecture)
-- -----------------------------------------------------------------------------
-- Points des pronostics déjà calculés par le moteur (P2), limités aux membres non
-- exclus et, après une remise à zéro, aux questions verrouillées depuis. Même
-- départage que le concours : points, scores exacts, bons résultats, inscription.
-- Visible par les mêmes personnes que la ligue (membres, admin du CSE, super-admin).
create function pronos.league_standings(p_league uuid)
returns table (participant_id uuid, points integer, exact_count integer, outcome_count integer, rank integer)
language sql
stable
security definer
set search_path = ''
as $$
  with l as (
    select l.* from pronos.leagues l
     where l.id = p_league
       and ((pronos_private.in_my_org(l.org_id)
             and (pronos_private.is_league_member(l.id) or platform_private.is_org_admin()))
            or platform_private.is_platform_admin())
  ), t as (
    select p.id, p.joined_at,
           coalesce(sum(pr.points), 0)::integer as points,
           (count(*) filter (where pr.is_exact))::integer as exact_count,
           (count(*) filter (where pr.is_outcome))::integer as outcome_count
      from l
      join pronos.league_members lm on lm.league_id = l.id
      join pronos.participants p on p.id = lm.participant_id and p.excluded_at is null
      left join (pronos.predictions pr
                 join pronos.questions q on q.id = pr.question_id
                 left join pronos.matches m on m.id = q.match_id)
        on pr.participant_id = p.id
       and (l.points_since is null or coalesce(m.kickoff_at, q.locks_at) >= l.points_since)
     group by p.id, p.joined_at
  )
  select t.id, t.points, t.exact_count, t.outcome_count,
         (rank() over (order by t.points desc, t.exact_count desc, t.outcome_count desc, t.joined_at asc))::integer
    from t
   order by 5, t.joined_at
$$;

comment on function pronos.league_standings(uuid) is
  'Classement d''une ligue visible par l''appelant : points du concours des membres non exclus, depuis la dernière remise à zéro.';

comment on function pronos.delete_league(uuid) is
  'Admin du CSE : supprime une ligue et ses adhésions (les points du concours ne changent pas).';

-- -----------------------------------------------------------------------------
-- 5. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
revoke all on pronos.leagues, pronos.league_members from public, anon, authenticated, service_role;
revoke execute on function
  pronos_private.is_league_member(uuid),
  pronos_private.league_name(text),
  pronos_private.admin_league(uuid),
  pronos.create_league(uuid, text),
  pronos.rename_league(uuid, text),
  pronos.add_league_members(uuid, uuid[]),
  pronos.remove_league_member(uuid, uuid),
  pronos.delete_league(uuid),
  pronos.reset_league(uuid),
  pronos.league_standings(uuid)
from public, anon, authenticated, service_role;

grant select on pronos.leagues, pronos.league_members to authenticated;
grant execute on function pronos_private.is_league_member(uuid) to authenticated;
grant execute on function
  pronos.create_league(uuid, text),
  pronos.rename_league(uuid, text),
  pronos.add_league_members(uuid, uuid[]),
  pronos.remove_league_member(uuid, uuid),
  pronos.delete_league(uuid),
  pronos.reset_league(uuid),
  pronos.league_standings(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Politiques RLS (second verrou) : lecture seulement
-- -----------------------------------------------------------------------------
-- Membres de la ligue et admin du CSE ; super-admin comme ailleurs.
alter table pronos.leagues        enable row level security;
alter table pronos.league_members enable row level security;

create policy leagues_select on pronos.leagues for select to authenticated
  using ((pronos_private.in_my_org(org_id)
          and (pronos_private.is_league_member(id) or (select platform_private.is_org_admin())))
         or (select platform_private.is_platform_admin()));
create policy league_members_select on pronos.league_members for select to authenticated
  using ((pronos_private.in_my_org(org_id)
          and (pronos_private.is_league_member(league_id) or (select platform_private.is_org_admin())))
         or (select platform_private.is_platform_admin()));
