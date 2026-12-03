// Avant les tests : vérifie la cible (base locale uniquement). Repris de Kollex.
import { existsSync, readFileSync } from "node:fs";

/** Charge .env.local (sans écraser les variables déjà définies) ; transmis aux tests. */
function loadEnvLocal(path = ".env.local") {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

export default function globalSetup() {
  loadEnvLocal();
  if (process.env.SUPABASE_ENV !== "local") {
    throw new Error(`Tests de bout en bout : SUPABASE_ENV doit valoir « local » (actuellement « ${process.env.SUPABASE_ENV ?? ""} »). Ils ne visent jamais hub-dev ni la prod.`);
  }
}
