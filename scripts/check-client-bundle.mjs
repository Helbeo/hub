// Contrôle de sécurité lancé après chaque build (Vercel compris) :
// la clé secrète Supabase ne doit JAMAIS être utilisée côté navigateur.
// Repris de Kollex (scripts/check-client-bundle.mjs), sans la page d'accès.
// Le build échoue si :
//   1. une variable NEXT_PUBLIC_* (envoyée au navigateur) contient une clé secrète
//      ou porte un nom de secret ;
//   2. le code de l'application (src/) lit SUPABASE_SECRET_KEY ou parle de service_role :
//      l'application n'en a pas besoin, seuls les scripts d'administration s'en servent ;
//   3. le code envoyé au navigateur (.next/static) contient une clé secrète
//      (« sb_secret_… », un jeton service_role ou la valeur de SUPABASE_SECRET_KEY).
// Il vérifie aussi que la clé publique est bien une clé publique.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const problems = [];

function jwtRole(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return payload.role ?? null;
  } catch {
    return null;
  }
}

function walk(dir, exts, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, exts, out);
    else if (exts.some((e) => p.endsWith(e))) out.push(p);
  }
  return out;
}

// 1. Variables publiques
for (const [name, value = ""] of Object.entries(process.env)) {
  if (!name.startsWith("NEXT_PUBLIC_")) continue;
  if (/SECRET|SERVICE_ROLE|ACCESS_TOKEN|PASSWORD/i.test(name)) problems.push(`variable publique au nom de secret : ${name}`);
  if (value.startsWith("sb_secret_")) problems.push(`${name} contient une clé secrète (sb_secret_…)`);
  if (value.split(".").length === 3 && jwtRole(value) === "service_role") problems.push(`${name} contient un jeton service_role`);
}
const pub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (pub && !pub.startsWith("sb_publishable_") && jwtRole(pub) !== "anon") {
  problems.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY n'est pas une clé publique (sb_publishable_… attendu)");
}

// 2. Code de l'application
for (const file of walk("src", [".ts", ".tsx", ".js", ".jsx", ".mjs"])) {
  const text = readFileSync(file, "utf8");
  if (/SUPABASE_SECRET_KEY|SERVICE_ROLE_KEY|service_role|sb_secret_/.test(text)) {
    problems.push(`${file} fait référence à la clé secrète : l'application ne doit pas l'utiliser`);
  }
}

// 3. Code envoyé au navigateur
const secret = process.env.SUPABASE_SECRET_KEY;
const clientFiles = walk(".next/static", [".js", ".json", ".html", ".txt"]);
if (!clientFiles.length) problems.push("dossier .next/static introuvable : lancez ce contrôle après « next build »");
for (const file of clientFiles) {
  const text = readFileSync(file, "utf8");
  // Une vraie clé : « sb_secret_ » suivi d'au moins 16 caractères. Le préfixe seul
  // apparaît dans la bibliothèque Supabase (reconnaissance du type de clé) : sans danger.
  if (/sb_secret_[A-Za-z0-9_-]{16,}/.test(text)) problems.push(`${file} contient une clé « sb_secret_… »`);
  if (secret && secret.length > 10 && text.includes(secret)) problems.push(`${file} contient la valeur de SUPABASE_SECRET_KEY`);
  for (const m of text.matchAll(/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/g)) {
    if (jwtRole(m[0]) === "service_role") problems.push(`${file} contient un jeton service_role`);
  }
}

if (problems.length) {
  console.error("\n⛔ Contrôle « clé secrète » : ÉCHEC");
  for (const p of problems) console.error(`   • ${p}`);
  process.exit(1);
}
console.log(`✅ Contrôle « clé secrète » : aucune clé secrète côté navigateur (${clientFiles.length} fichiers vérifiés).`);
