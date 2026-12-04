// Jeu de démonstration de hub-dev (T6b) : demo-a et demo-b, PRONOS sur demo-a,
// invitation du premier admin de demo-a, membres fictifs sur demo-b, super-admin.
// Relançable sans doublon. SQL : supabase/tests/fixtures/demo-dev.psql (le même, testé par pgTAP).
//
// Usage :
//   npm run demo:dev -- --admin-email <adresse>
// 1er passage : crée tout et invite l'adresse comme premier admin de demo-a.
// Après la première connexion sur https://demo-a.<domaine>/connexion, relancer :
// le compte devient super-admin.
import { assertDevTarget, loadEnvLocal } from "./lib/dev-guard.mjs";
import { demoSql, parseDemoArgs } from "./lib/demo-args.mjs";
import { managementQuery } from "./lib/management-api.mjs";

const args = parseDemoArgs(process.argv.slice(2));
if (!args.ok) {
  console.error(`⛔ ${args.erreur}`);
  process.exit(1);
}

loadEnvLocal();
// Garde-fou : s'arrête net si la cible n'est pas hub-dev, avant toute requête.
const ref = assertDevTarget();
const query = managementQuery(ref);

try {
  const lignes = await query(demoSql(args.email));
  const r = lignes.at(-1)?.resume;
  if (!r) throw new Error("Résumé absent de la réponse.");
  console.log(`✅ CSE : ${r.cse.join(", ")} ; PRONOS sur demo-a : ${r.pronos_demo_a ? "actif" : "inactif"} ; membres fictifs sur demo-b : ${r.membres_fictifs_demo_b}.`);
  if (r.autre_cse) console.log("⚠️  Ce compte est membre d'un autre CSE : aucune invitation créée.");
  else if (r.role_demo_a) console.log(`✅ Compte membre de demo-a (rôle : ${r.role_demo_a}).`);
  else if (r.invitation_en_cours) console.log("✅ Invitation de premier admin de demo-a en cours (30 jours) : se connecter sur demo-a avec cette adresse.");
  if (r.super_admin) console.log("✅ Compte super-admin.");
  else console.log("ℹ️  Super-admin : relance ce script après ta première connexion.");
} catch (e) {
  const m = /"message":"(?:Failed to run sql query: )?(?:ERROR:\s+)?(?:P0001: )?([^"\\]+)/.exec(e.message);
  console.error(`⛔ ${m ? m[1] : e.message}`);
  process.exit(1);
}
