// Outils communs aux scripts qui écrivent dans un projet Supabase (repris de Kollex).
import { existsSync, readFileSync } from "node:fs";

/** Charge .env.local dans process.env (sans écraser les variables déjà définies). */
export function loadEnvLocal(path = ".env.local") {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

function fail(msg) {
  console.error(`\n⛔ Garde-fou : ${msg}\n   Rien n'a été envoyé.\n`);
  process.exit(1);
}

/**
 * Garde-fou : arrête le script si la cible n'est pas le projet de dev hub-dev.
 * L'identifiant de hub-dev n'est jamais écrit dans le code : il vient de
 * SUPABASE_PROJECT_REF (.env.local ou environnement).
 * Vérifie SUPABASE_ENV=dev, SUPABASE_PROJECT_REF, la cohérence de l'URL et du
 * projet lié par la CLI. Renvoie l'identifiant du projet.
 */
export function assertDevTarget() {
  const env = process.env.SUPABASE_ENV;
  const ref = process.env.SUPABASE_PROJECT_REF;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

  if (env !== "dev") fail(`SUPABASE_ENV vaut « ${env ?? "(vide)"} » au lieu de « dev ».`);
  if (!ref) fail("SUPABASE_PROJECT_REF est vide.");
  if (url && !url.includes(`${ref}.supabase.co`)) {
    fail(`NEXT_PUBLIC_SUPABASE_URL (${url}) ne correspond pas au projet ${ref}.`);
  }

  const linkedRefFile = "supabase/.temp/project-ref";
  if (existsSync(linkedRefFile)) {
    const linked = readFileSync(linkedRefFile, "utf8").trim();
    if (linked !== ref) fail(`la CLI est liée au projet ${linked}, pas à ${ref}.`);
  }

  console.log(`✅ Cible vérifiée : projet de dev hub-dev (${ref}).`);
  return ref;
}

/**
 * Cible d'un script de données (seed, import) :
 *  - SUPABASE_ENV=local : base locale (URL 127.0.0.1 / localhost) ;
 *  - SUPABASE_ENV=dev   : hub-dev (vérifications de assertDevTarget) ;
 *  - SUPABASE_ENV=prod  : seulement si allowProd ET le drapeau --prod est passé.
 * Renvoie { env, url, secretKey }.
 */
export function assertDataTarget({ allowProd = false } = {}) {
  const env = process.env.SUPABASE_ENV;
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!url) fail("NEXT_PUBLIC_SUPABASE_URL est vide.");
  if (!secretKey) fail("SUPABASE_SECRET_KEY est vide (clé secrète, serveur uniquement).");

  if (env === "local") {
    if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
      fail(`SUPABASE_ENV=local mais l'URL (${url}) n'est pas une base locale.`);
    }
    console.log(`✅ Cible vérifiée : base locale ${url}.`);
  } else if (env === "dev") {
    assertDevTarget();
  } else if (env === "prod") {
    if (!allowProd) fail("ce script ne vise jamais la prod.");
    if (!process.argv.includes("--prod")) fail("SUPABASE_ENV=prod : ajoutez --prod pour confirmer.");
    const ref = process.env.SUPABASE_PROJECT_REF;
    if (!ref || !url.includes(`${ref}.supabase.co`)) fail("URL et SUPABASE_PROJECT_REF ne correspondent pas.");
    console.log(`⚠️  Cible : PRODUCTION (${ref}).`);
  } else {
    fail(`SUPABASE_ENV vaut « ${env ?? "(vide)"} » (attendu : local ou dev).`);
  }
  return { env, url, secretKey };
}
