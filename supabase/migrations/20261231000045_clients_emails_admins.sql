-- =============================================================================
-- E-mail des admins d'un client dans la console (demande de Lucas du 22/12/2026).
--
-- platform.list_clients (migration 22) renvoie en plus admin_emails : l'adresse des admins
-- actuels de chaque client, du plus ancien au plus récent ; tableau vide s'il n'en a pas.
-- Le type de retour change : la fonction est supprimée puis recréée (« create or replace »
-- ne le permet pas), avec les mêmes droits.
--
-- Isolation : inchangée. Fonction réservée aux super-admins (require_platform_admin), déjà
-- seuls à voir l'adresse de l'admin invité ; un admin ou un membre de CSE reste refusé (42501).
-- Aucune table modifiée, aucun impact sur la migration de Kollex.
-- Vérifié par supabase/tests/28_clients.test.sql.
-- =============================================================================

drop function platform.list_clients();

create function platform.list_clients()
returns table (
  id uuid, kind text, name text, subdomain text, branding jsonb, email_domains text[],
  created_at timestamptz, modules text[], members integer, admins integer,
  pending_admin_email text, pending_admin_expires_at timestamptz,
  admin_emails text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform platform_private.require_platform_admin();
  return query
    select o.id, o.kind, o.name, o.subdomain, o.branding, o.email_domains, o.created_at,
           coalesce((select array_agg(om.module order by om.module) from platform.org_modules om
                      where om.org_id = o.id and om.disabled_at is null), '{}'),
           (select count(*)::integer from platform.memberships m where m.org_id = o.id),
           (select count(*)::integer from platform.memberships m where m.org_id = o.id and m.role = 'admin'),
           i.email, i.expires_at,
           coalesce((select array_agg(u.email::text order by m.created_at, u.email) from platform.memberships m
                      join auth.users u on u.id = m.user_id
                      where m.org_id = o.id and m.role = 'admin'), '{}')
      from platform.organizations o
      left join lateral (
        -- Dernière invitation admin encore utilisable.
        select x.email, x.expires_at from platform.invitations x
         where x.org_id = o.id and x.role = 'admin' and x.used_at is null and x.revoked_at is null
           and (x.expires_at is null or x.expires_at > now())
         order by x.created_at desc limit 1
      ) i on true
     order by o.created_at desc, o.subdomain;
end
$$;

comment on function platform.list_clients() is
  'Super-admin : tous les clients, avec leurs modules actifs, leur nombre de membres et d''admins, '
  'l''invitation admin en cours et l''adresse de leurs admins.';

revoke execute on function platform.list_clients() from public, anon, authenticated, service_role;
grant execute on function platform.list_clients() to authenticated;
