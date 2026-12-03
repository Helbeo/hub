// Applique sur hub-dev les migrations de supabase/migrations qui n'y sont pas encore.
//
// Passe par l'API d'administration Supabase (https://api.supabase.com), pour
// fonctionner même sans accès direct à la base. Chaque migration est appliquée
// dans une transaction et enregistrée dans supabase_migrations.schema_migrations,
// exactement comme le fait « supabase db push » : les deux méthodes restent
// interchangeables.
//
// Usage :
//   node scripts/push-migrations-dev.mjs            # applique
//   node scripts/push-migrations-dev.mjs --dry-run  # liste seulement
//
// Variables : SUPABASE_ENV=dev, SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN
// (jeton personnel Supabase ; lu dans .env.local s'il y est).
// Dans un environnement où un proxy authentifie déjà les appels à api.supabase.com
// (environnement de travail de Claude), SUPABASE_API_VIA_PROXY=1 remplace le jeton.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { assertDevTarget, loadEnvLocal } from "./lib/dev-guard.mjs";
import { selectMigrationFiles } from "./lib/migrations.mjs";

loadEnvLocal();
// Garde-fou : s'arrête net si la cible n'est pas hub-dev.
const ref = assertDevTarget();
const token = process.env.SUPABASE_ACCESS_TOKEN;
const viaProxy = process.env.SUPABASE_API_VIA_PROXY === "1";
const dryRun = process.argv.includes("--dry-run");
if (!token && !viaProxy) {
  console.error("⛔ SUPABASE_ACCESS_TOKEN manquant (jeton personnel Supabase).");
  process.exit(1);
}

async function query(sql, readOnly = false) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { ...(viaProxy ? {} : { Authorization: `Bearer ${token}` }), "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql, read_only: readOnly }),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} : ${body}`);
  return JSON.parse(body);
}

const dollarQuote = (s) => {
  let tag = "mig";
  while (s.includes(`$${tag}$`)) tag += "_";
  return `$${tag}$${s}$${tag}$`;
};

const dir = "supabase/migrations";
// Migrations versionnées uniquement : jamais supabase/seed.sql (hors de ce dossier, et filtré).
const files = selectMigrationFiles(readdirSync(dir));

const [{ exists }] = await query(
  "select to_regclass('supabase_migrations.schema_migrations') is not null as exists",
  true,
);
const applied = new Set(
  exists
    ? (await query("select version from supabase_migrations.schema_migrations", true)).map((r) => r.version)
    : [],
);

const pending = files.filter((f) => !applied.has(f.split("_")[0]));
console.log(`Fichiers lus : ${dir}/<numéro>_<nom>.sql uniquement.`);
// Ce qui n'est jamais envoyé (affiché pour le vérifier à l'essai à blanc).
const ignored = [
  ...readdirSync(dir).filter((f) => !files.includes(f)).map((f) => join(dir, f)),
  ...(existsSync("supabase/seed.sql") ? ["supabase/seed.sql"] : []),
];
console.log(`Jamais envoyés : ${ignored.length ? ignored.join(", ") : "(aucun autre fichier)"}`);
console.log(`Projet ${ref} : ${applied.size} migration(s) déjà appliquée(s), ${pending.length} à appliquer.`);
for (const f of pending) console.log(`  • ${f}`);
if (dryRun || pending.length === 0) process.exit(0);

await query(`
  create schema if not exists supabase_migrations;
  create table if not exists supabase_migrations.schema_migrations (
    version text primary key, statements text[], name text
  );
`);

for (const f of pending) {
  const [version, ...rest] = f.replace(/\.sql$/, "").split("_");
  const name = rest.join("_");
  const sql = readFileSync(join(dir, f), "utf8");
  process.stdout.write(`→ ${f} … `);
  try {
    await query(`begin;
${sql}
;
insert into supabase_migrations.schema_migrations (version, name, statements)
values (${dollarQuote(version)}, ${dollarQuote(name)}, array[${dollarQuote(sql)}]);
commit;`);
    console.log("ok");
  } catch (e) {
    console.log("ÉCHEC");
    console.error(e.message);
    console.error("Migration annulée. Les suivantes n'ont pas été appliquées.");
    process.exit(1);
  }
}
console.log("✅ Terminé.");
