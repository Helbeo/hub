// Applique la config Auth de hub-dev (T6c) par l'API d'administration Supabase :
// Site URL, adresses de retour autorisées, modèle et sujet du lien magique (lus dans
// supabase/config.toml et supabase/templates/). Puis relit la config et affiche
// l'écart attendu / obtenu. Même garde-fou de cible que demo:dev.
//
// Usage : npm run auth:config:dev
// Jeton : SUPABASE_ACCESS_TOKEN avec les droits « auth_config_read » et « auth_config_write ».
import { assertDevTarget, loadEnvLocal } from "./lib/dev-guard.mjs";
import { managementRequest } from "./lib/management-api.mjs";
import { VERIFIES, autresFournisseursActifs, configAttendue, ecarts } from "./lib/auth-config.mjs";

let attendu;
try {
  attendu = configAttendue();
} catch (e) {
  console.error(`⛔ ${e.message}`);
  process.exit(1);
}

loadEnvLocal();
// Garde-fou : s'arrête net si la cible n'est pas hub-dev, avant toute requête.
const ref = assertDevTarget();
const api = managementRequest(ref);

const court = (v) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s === undefined ? "(absent)" : s.length > 70 ? `${s.slice(0, 70).replace(/\n/g, " ")}… (${s.length} caractères)` : s;
};

try {
  await api("PATCH", "/config/auth", attendu);
  const obtenu = await api("GET", "/config/auth");

  let ok = true;
  console.log("\nRéglages appliqués (attendu / obtenu) :");
  for (const cle of Object.keys(attendu)) {
    const [e] = ecarts({ [cle]: attendu[cle] }, obtenu);
    console.log(`${e ? "❌" : "✅"} ${cle} : ${court(obtenu?.[cle])}${e ? `\n     attendu : ${court(attendu[cle])}` : ""}`);
    if (e) ok = false;
  }

  console.log("\nRéglages vérifiés, non modifiés (docs/supabase-setup.md) :");
  for (const e of ecarts(VERIFIES, obtenu)) {
    console.log(`❌ ${e.cle} : ${court(e.obtenu)} (attendu : ${court(e.attendu)})`);
    ok = false;
  }
  const autres = autresFournisseursActifs(obtenu);
  if (autres.length) {
    console.log(`❌ autres méthodes de connexion actives : ${autres.join(", ")}`);
    ok = false;
  }
  if (ok) console.log("✅ tous conformes.");
  process.exit(ok ? 0 : 1);
} catch (e) {
  console.error(`⛔ ${e.message}`);
  process.exit(1);
}
