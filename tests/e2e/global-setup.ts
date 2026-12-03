// Avant les tests : vérifie la cible (base locale uniquement, repris de Kollex), puis
// attend que le serveur d'auth local ait chargé le modèle d'e-mail du HUB (au
// démarrage, il peut encore envoyer le modèle par défaut de Supabase).
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";

/** Charge .env.local (sans écraser les variables déjà définies) ; transmis aux tests. */
function loadEnvLocal(path = ".env.local") {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const SUJET = "Votre lien de connexion";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function attendreModeleEmail() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
  const email = "admin@demo-a.test";
  for (let i = 0; i < 20; i++) {
    await fetch(`${url}/auth/v1/otp`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ email, create_user: false }),
    });
    await sleep(1_500);
    const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
    const { messages = [] } = (await r.json()) as { messages?: { Subject: string }[] };
    if (messages[0]?.Subject === SUJET) {
      await fetch(`${MAILPIT}/api/v1/messages`, { method: "DELETE" });
      return;
    }
  }
  throw new Error(`Le serveur d'auth local n'envoie pas le modèle « ${SUJET} » (supabase/config.toml).`);
}

export default async function globalSetup() {
  loadEnvLocal();
  if (process.env.SUPABASE_ENV !== "local") {
    throw new Error(`Tests de bout en bout : SUPABASE_ENV doit valoir « local » (actuellement « ${process.env.SUPABASE_ENV ?? ""} »). Ils ne visent jamais hub-dev ni la prod.`);
  }
  rmSync("playwright-captures", { recursive: true, force: true });
  mkdirSync("playwright-captures", { recursive: true });
  await attendreModeleEmail();
}
