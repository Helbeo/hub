// Active, suspend ou réactive un module pour un CSE de hub-dev (T6a), en attendant
// l'espace super-admin. Appelle platform.set_org_module (journalisée dans audit_log),
// par l'API d'administration Supabase, après le même garde-fou de cible que db:push:dev.
// Réutilisé par le script de démo (T6b).
//
// Usage :
//   npm run module:dev -- <sous-domaine> <module> on|off
//   npm run module:dev -- demo pronos on    # active (ou réactive)
//   npm run module:dev -- demo pronos off   # suspend (ligne et réglages gardés)
import { assertDevTarget, loadEnvLocal } from "./lib/dev-guard.mjs";
import { managementQuery } from "./lib/management-api.mjs";
import { moduleSql, parseModuleArgs } from "./lib/module-args.mjs";

const args = parseModuleArgs(process.argv.slice(2));
if (!args.ok) {
  console.error(`⛔ ${args.erreur}`);
  process.exit(1);
}

loadEnvLocal();
// Garde-fou : s'arrête net si la cible n'est pas hub-dev.
const ref = assertDevTarget();
const query = managementQuery(ref);

try {
  const [{ ligne }] = await query(moduleSql(args));
  const etat = ligne?.disabled_at ? `suspendu depuis ${ligne.disabled_at}` : `actif depuis ${ligne?.enabled_at}`;
  console.log(`✅ ${args.module} sur ${args.subdomain} : ${etat}.`);
} catch (e) {
  // Message de la base (« CSE introuvable. », « Module inconnu. ») s'il y en a un.
  const m = /"message":"(?:Failed to run sql query: )?(?:ERROR:\s+)?(?:P0001: )?([^"\\]+)/.exec(e.message);
  console.error(`⛔ ${m ? m[1] : e.message}`);
  process.exit(1);
}
