// Contrôle lancé avec « npm run lint » (donc dans la CI) : schémas exposés par l'API
// dans supabase/config.toml ([api] schemas et extra_search_path).
// Règles du projet (CLAUDE.md) :
//   - `public` n'est jamais exposé (rien n'y est créé) ;
//   - les schémas d'aide RLS (`*_private`, dont platform_private) ne sont jamais exposés :
//     leurs fonctions security definer ne doivent pas être appelables par /rest/v1/rpc ;
//   - `platform` est exposé.
// Sur hub-dev, le même réglage se fait à la main : docs/supabase-setup.md.
import { readFileSync } from "node:fs";

const toml = readFileSync("supabase/config.toml", "utf8");
const api = toml.split(/^\[api\]\s*$/m)[1]?.split(/^\[/m)[0] ?? "";
const list = (key) => {
  const m = api.match(new RegExp(`^${key}\\s*=\\s*\\[([^\\]]*)\\]`, "m"));
  return m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : null;
};

const problems = [];
const schemas = list("schemas");
const searchPath = list("extra_search_path");
if (!schemas) problems.push("[api] schemas introuvable dans supabase/config.toml");
else {
  if (schemas.includes("public")) problems.push("[api] schemas expose « public »");
  for (const s of schemas.filter((s) => s.endsWith("_private"))) problems.push(`[api] schemas expose « ${s} » (schéma privé d'aide RLS)`);
  if (!schemas.includes("platform")) problems.push("[api] schemas n'expose pas « platform »");
}
if (searchPath?.includes("public")) problems.push("[api] extra_search_path contient « public »");
for (const s of (searchPath ?? []).filter((s) => s.endsWith("_private"))) problems.push(`[api] extra_search_path contient « ${s} »`);

if (problems.length) {
  console.error("\n⛔ Contrôle « schémas exposés » : ÉCHEC");
  for (const p of problems) console.error(`   • ${p}`);
  process.exit(1);
}
console.log(`✅ Contrôle « schémas exposés » : ${schemas.join(", ")} (ni public ni schéma privé).`);
