-- =============================================================================
-- KOLLEX (K6) : activer le module crée la collection de base du CSE.
--
-- Plan d'ensemble (https://claude.ai/artifact/9t2N545tsaWBhJt5YHgVd8, étape K6) :
-- « Activation du module = création de l'extension de base du CSE ». Jusqu'ici, aucune fonction
-- ne la créait : le lancement du jeu (launch_game) était refusé tant qu'elle manquait.
--
--   • Déclencheur sur platform.org_modules : quand Kollex devient actif pour un CSE (ligne
--     ajoutée, ou réactivée), sa collection de base « Collection de base » est créée si elle
--     n'existe pas encore. Une collection déjà là est gardée telle quelle (réactivation après
--     suspension : rien n'est recréé ni effacé).
--   • Rattrapage : les CSE où Kollex est déjà actif reçoivent la leur s'ils n'en ont pas.
--   • Suspendre ou masquer le module ne supprime rien. Supprimer un client supprime tout ce
--     qui est à lui dans le schéma kollex, collection comprise (cascade depuis
--     platform.organizations, K1).
--
-- La fonction du déclencheur est interne (kollex_private), jamais appelée par l'API.
-- =============================================================================

create function kollex_private.creer_collection_de_base()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.module = 'kollex' and new.disabled_at is null then
    insert into kollex.sets (org_id, name, is_base)
    values (new.org_id, 'Collection de base', true)
    on conflict (org_id) where is_base do nothing;
  end if;
  return null;
end
$$;

comment on function kollex_private.creer_collection_de_base() is
  'Déclencheur : Kollex actif pour un CSE → sa collection de base est créée si elle manque. Interne.';

revoke all on function kollex_private.creer_collection_de_base() from public, anon, authenticated, service_role;

create trigger org_modules_kollex_collection_de_base
  after insert or update of disabled_at on platform.org_modules
  for each row execute function kollex_private.creer_collection_de_base();

-- Rattrapage : CSE où Kollex est déjà actif.
insert into kollex.sets (org_id, name, is_base)
select om.org_id, 'Collection de base', true
  from platform.org_modules om
 where om.module = 'kollex' and om.disabled_at is null
on conflict (org_id) where is_base do nothing;
