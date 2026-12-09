-- =============================================================================
-- HUB — Visite guidée de l'administration — Migration 24
-- -----------------------------------------------------------------------------
-- Demande de Lucas (09/12/2026) : à sa première connexion, l'admin d'un CSE est
-- guidé pas à pas dans les menus d'administration. La visite ne s'affiche qu'une
-- fois : la base retient qu'elle a été terminée ou passée.
--
--   • platform.memberships.admin_tour_done_at   date de fin (ou d'abandon) de la
--     visite ; null = visite encore à faire. Lisible par les membres du CSE
--     (comme le reste de l'annuaire), jamais écrite directement.
--   • platform.finish_admin_tour()              admin de son CSE : marque SA visite
--     comme faite (idempotent : la première date est gardée).
--
-- Isolation (CLAUDE.md) : la fonction ne touche que la ligne du compte connecté
-- (user_id = auth.uid(), org_id = son CSE) ; security definer, search_path vide.
-- Nouvelle exception advisor 0029 (authenticated) : finish_admin_tour, listée dans
-- docs/phases/plan-visite-admin.md et contrôlée par 10_isolation et 20_org_public.
-- Kollex : colonne propre au HUB, nullable, sans équivalent dans profiles. La future
-- migration de Kollex n'a rien à mapper (les admins importés la verront une fois).
-- Vérifié par supabase/tests/31_visite_admin.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Colonne
-- -----------------------------------------------------------------------------
alter table platform.memberships add column admin_tour_done_at timestamptz;

comment on column platform.memberships.admin_tour_done_at is
  'Visite guidée de l''administration terminée ou passée le … ; null = à faire (admins). '
  'Écrite uniquement par platform.finish_admin_tour().';

-- Lecture : même règle que les autres colonnes de l'annuaire (RLS memberships_select).
grant select (admin_tour_done_at) on platform.memberships to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Marquer la visite comme faite
-- -----------------------------------------------------------------------------
create function platform.finish_admin_tour()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org  uuid := platform_private.current_org_id();
  v_done timestamptz;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;

  update platform.memberships m
     set admin_tour_done_at = coalesce(m.admin_tour_done_at, now())
   where m.user_id = auth.uid() and m.org_id = v_org
  returning m.admin_tour_done_at into v_done;

  return jsonb_build_object('done_at', v_done);
end
$$;

comment on function platform.finish_admin_tour() is
  'Admin du CSE : sa visite guidée de l''administration est terminée ou passée (ne s''affiche plus).';

-- -----------------------------------------------------------------------------
-- 3. Droits SQL
-- -----------------------------------------------------------------------------
revoke execute on function platform.finish_admin_tour() from public, anon, authenticated, service_role;
grant execute on function platform.finish_admin_tour() to authenticated;
