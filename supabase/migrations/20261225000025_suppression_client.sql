-- =============================================================================
-- HUB — Suppression d'un client — Migration 25
-- -----------------------------------------------------------------------------
-- Demande de Lucas (09/12/2026) : « il faut pouvoir supprimer un client ».
--
--   • platform.delete_client(sous-domaine, confirmation)   super-admin seulement.
--     La confirmation doit être le sous-domaine lui-même (saisi à nouveau à l'écran).
--     Supprime le client et, par les clés étrangères (on delete cascade), TOUT ce qui
--     lui est rattaché : membres, entités, modules, invitations, codes, événements et
--     inscriptions, message, journal du client, PRONOS, JARGO.
--     Puis supprime les comptes de ses membres (un compte = un client en v1), sauf
--     les super-admins et le compte qui supprime. Irréversible.
--     Journal de la plateforme (org_id null, survit à la suppression) : delete_org,
--     avec sous-domaine, type, nombres de membres et de comptes, jamais d'adresse.
--   • Images des événements (bucket event-images, dossier <org_id>/) : la base ne
--     peut pas supprimer de fichier Storage ; l'application les retire juste après,
--     par l'API Storage, grâce à deux politiques réservées aux super-admins.
--
-- Isolation : seul un super-admin (is_platform_admin) agit, sur le seul client nommé.
-- Nouvelle exception advisor 0029 (authenticated) : delete_client, listée dans
-- docs/phases/plan-suppression-client.md, contrôlée par 10_isolation et 20_org_public.
-- Kollex : aucune table modifiée.
-- Vérifié par supabase/tests/32_suppression_client.test.sql.
-- =============================================================================

create function platform.delete_client(p_subdomain text, p_confirmation text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub     text := lower(btrim(coalesce(p_subdomain, '')));
  v_org     platform.organizations;
  v_users   uuid[];
  v_members integer;
  v_comptes integer;
begin
  perform platform_private.require_platform_admin();
  select * into v_org from platform.organizations o where o.subdomain = v_sub;
  if v_org.id is null then
    raise exception 'Client introuvable.';
  end if;
  if lower(btrim(coalesce(p_confirmation, ''))) <> v_org.subdomain then
    raise exception 'Confirmation incorrecte : saisissez l''adresse du client (%).', v_org.subdomain;
  end if;

  select count(*)::integer, coalesce(array_agg(m.user_id), '{}')
    into v_members, v_users
    from platform.memberships m where m.org_id = v_org.id;

  delete from platform.organizations o where o.id = v_org.id;

  -- Comptes des anciens membres : sans client, ils ne servent plus. Jamais un
  -- super-admin, jamais le compte connecté, jamais un compte encore membre ailleurs.
  delete from auth.users u
   where u.id = any (v_users)
     and u.id <> auth.uid()
     and not exists (select 1 from platform.platform_admins pa where pa.user_id = u.id)
     and not exists (select 1 from platform.memberships m where m.user_id = u.id);
  get diagnostics v_comptes = row_count;

  perform platform_private.audit(null, 'delete_org', jsonb_build_object(
    'org_id', v_org.id, 'subdomain', v_org.subdomain, 'kind', v_org.kind,
    'members', v_members, 'accounts_deleted', v_comptes));

  return jsonb_build_object('org_id', v_org.id, 'subdomain', v_org.subdomain,
    'members', v_members, 'accounts_deleted', v_comptes);
end
$$;

comment on function platform.delete_client(text, text) is
  'Super-admin : supprime un client (confirmation = son sous-domaine), toutes ses données et les comptes de ses membres '
  '(sauf super-admins). Irréversible. Journalisée (delete_org, journal de la plateforme).';

revoke execute on function platform.delete_client(text, text) from public, anon, authenticated, service_role;
grant execute on function platform.delete_client(text, text) to authenticated;

-- Images des événements d'un client supprimé : lecture (liste) et suppression par un
-- super-admin, dans ce seul bucket. Aucun dépôt.
create policy event_images_platform_select on storage.objects for select to authenticated
  using (bucket_id = 'event-images' and (select platform_private.is_platform_admin()));

create policy event_images_platform_delete on storage.objects for delete to authenticated
  using (bucket_id = 'event-images' and (select platform_private.is_platform_admin()));
