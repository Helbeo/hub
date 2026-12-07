-- =============================================================================
-- HUB — Annonce du CSE — Migration 19 : message d'un admin, affiché sur l'accueil
-- -----------------------------------------------------------------------------
-- Demande de Lucas (07/12/2026) : au-dessus de « Vos applications », un admin du
-- CSE diffuse un message aux salariés, dans un bandeau qui ne s'affiche que si un
-- message est défini. Un message au plus par CSE ; l'admin le publie, le modifie
-- ou l'efface depuis /admin/annonce.
--
--   • platform.announcements          une ligne par CSE qui a un message en cours
--                                     (lecture : membres de leur CSE ; super-admin tout)
--   • platform.set_announcement(text) admin de son CSE : publie, remplace ou efface
--                                     (texte vide = effacer) ; journalisé
--
-- Isolation (CLAUDE.md) : org_id clé de la table, RLS en double verrou (GRANT
-- select seul + politique), auteur = membre du MÊME CSE (FK composite), écriture
-- uniquement par la fonction security definer (search_path vide). Aucun droit
-- pour anon : un visiteur ne voit jamais le message.
-- Nouvelle exception advisor 0029 (authenticated) : set_announcement, listée dans
-- docs/phases/plan-annonce.md et contrôlée par 10_isolation et 20_org_public.
-- Aucun impact sur la future migration de Kollex (table propre au HUB).
-- Vérifié par supabase/tests/26_annonce.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Table
-- -----------------------------------------------------------------------------
create table platform.announcements (
  org_id     uuid primary key references platform.organizations (id) on delete cascade,
  message    text not null check (char_length(message) between 1 and 500 and message = btrim(message)),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  -- L'auteur est un membre de CE CSE ; s'il quitte le CSE, le message reste.
  foreign key (updated_by, org_id) references platform.memberships (user_id, org_id) on delete set null (updated_by)
);

-- Index de la clé étrangère composite (advisor « unindexed_foreign_keys »).
create index announcements_updated_by_idx on platform.announcements (updated_by, org_id);

comment on table platform.announcements is
  'Message du CSE affiché sur l''accueil, au-dessus des applications (un au plus par CSE). '
  'Lu par les membres du CSE ; écrit uniquement par set_announcement.';

-- -----------------------------------------------------------------------------
-- 2. Publier, modifier ou effacer
-- -----------------------------------------------------------------------------
create function platform.set_announcement(p_message text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org     uuid := platform_private.current_org_id();
  v_message text := btrim(replace(coalesce(p_message, ''), E'\r\n', E'\n'), E' \t\n\r');
  a         platform.announcements;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;

  -- Texte vide : le bandeau disparaît de l'accueil.
  if v_message = '' then
    delete from platform.announcements x where x.org_id = v_org;
    if found then
      perform platform_private.audit(v_org, 'clear_announcement', '{}'::jsonb);
    end if;
    return jsonb_build_object('message', null);
  end if;

  if char_length(v_message) > 500 then
    raise exception 'Le message ne doit pas dépasser 500 caractères.';
  end if;

  insert into platform.announcements as x (org_id, message, updated_by, updated_at)
  values (v_org, v_message, auth.uid(), now())
  on conflict (org_id) do update
    set message = excluded.message, updated_by = excluded.updated_by, updated_at = excluded.updated_at
  returning * into a;
  perform platform_private.audit(v_org, 'set_announcement', jsonb_build_object('message', a.message));

  return jsonb_build_object('message', a.message, 'updated_at', a.updated_at);
end
$$;
comment on function platform.set_announcement(text) is
  'Admin du CSE : publie ou remplace le message de l''accueil de son CSE (500 caractères au plus) ; texte vide = effacer.';

-- -----------------------------------------------------------------------------
-- 3. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
revoke all on platform.announcements from public, anon, authenticated, service_role;
grant select on platform.announcements to authenticated;

revoke execute on function platform.set_announcement(text) from public, anon, authenticated, service_role;
grant execute on function platform.set_announcement(text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Politique RLS (second verrou) : lecture seule, aucune politique d'écriture
-- -----------------------------------------------------------------------------
alter table platform.announcements enable row level security;

-- Membres du CSE ; super tout (l'application filtre en plus sur l'org_id du CSE résolu).
create policy announcements_select on platform.announcements for select to authenticated
  using (org_id = (select platform_private.current_org_id()) or (select platform_private.is_platform_admin()));
