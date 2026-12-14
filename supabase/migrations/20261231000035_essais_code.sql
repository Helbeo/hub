-- =============================================================================
-- Audit de sécurité du 13/12/2026 : limite des codes de connexion faux.
--
-- Le code à 6 chiffres (et le lien) sont vérifiés par le serveur du HUB auprès de
-- Supabase Auth, qui ne voit que l'adresse IP du serveur : sa limite (30 vérifications
-- par 5 minutes et par IP) est partagée par tous les visiteurs. Le serveur limite donc
-- lui-même les échecs, par empreinte d'IP et par empreinte d'adresse e-mail, AVANT
-- d'interroger Supabase. Les échecs sont enregistrés par record_join_attempt (même
-- table, empreintes distinctes : HMAC avec un préfixe propre aux codes) ; il manquait
-- une lecture qui n'enregistre rien : count_join_attempts.
--
-- Réservée au serveur (service_role), comme record_join_attempt : la liste fermée des
-- fonctions de service_role des tests pgTAP passe de 5 à 6.
-- =============================================================================

create function platform.count_join_attempts(p_ip_hash text, p_subdomain text,
  p_window interval default interval '1 hour')
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_window is null or p_window <= interval '0' or p_window > interval '24 hours' then
    raise exception 'Fenêtre invalide : entre 0 et 24 heures.';
  end if;
  return (select count(*)::integer from platform_private.join_attempts a
           where a.ip_hash = p_ip_hash
             and a.subdomain = lower(btrim(coalesce(p_subdomain, '')))
             and a.created_at > now() - p_window);
end
$$;

comment on function platform.count_join_attempts(text, text, interval) is
  'Serveur (service_role) : nombre d''essais enregistrés pour cette empreinte et ce sous-domaine dans la fenêtre, sans rien enregistrer.';

revoke execute on function platform.count_join_attempts(text, text, interval) from public, anon, authenticated;
grant execute on function platform.count_join_attempts(text, text, interval) to service_role;
