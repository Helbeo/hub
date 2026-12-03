// Boîte de réception de la base locale (Mailpit, inclus dans Supabase local).
import { expect, type Page } from "@playwright/test";

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

type Resume = { ID: string; Subject: string; Created: string };

/** Vide les e-mails reçus par cette adresse. */
export async function viderBoite(email: string) {
  await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`, { method: "DELETE" });
}

async function chercher(email: string): Promise<Resume[]> {
  const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
  return ((await r.json()) as { messages: Resume[] }).messages ?? [];
}

/** Nombre d'e-mails reçus par cette adresse. */
export async function nombreEmails(email: string) {
  return (await chercher(email)).length;
}

/** Dernier e-mail de connexion reçu : lien (vers /auth/confirmer) et code à 6 chiffres. */
export async function dernierEmail(email: string): Promise<{ lien: string; code: string; sujet: string }> {
  let msg: Resume | undefined;
  await expect.poll(async () => (msg = (await chercher(email))[0]) !== undefined, { timeout: 15_000 }).toBe(true);
  const d = (await (await fetch(`${MAILPIT}/api/v1/message/${msg!.ID}`)).json()) as { HTML: string; Subject: string };
  const lien = d.HTML.match(/href="([^"]*\/auth\/confirmer\?[^"]+)"/)?.[1]?.replaceAll("&amp;", "&");
  const code = d.HTML.match(/letter-spacing:6px">(\d{6})</)?.[1];
  if (!lien || !code) throw new Error(`E-mail sans lien ni code : ${d.Subject}`);
  return { lien, code, sujet: d.Subject };
}

// Le serveur d'auth refuse deux e-mails au même compte à moins d'1 s d'écart
// (max_frequency) : les demandes successives pour une adresse sont espacées.
const derniereDemande = new Map<string, number>();

/** Étape 1 : demande l'e-mail de connexion depuis la page. */
export async function demanderConnexion(page: Page, origine: string, email: string) {
  const attente = (derniereDemande.get(email) ?? 0) + 1_500 - Date.now();
  if (attente > 0) await page.waitForTimeout(attente);
  await viderBoite(email);
  await page.goto(`${origine}/connexion`);
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByRole("button", { name: "Recevoir un lien de connexion" }).click();
  await expect(page.getByRole("status")).toContainText("Si un compte existe pour cette adresse, un e-mail vient d'être envoyé");
  derniereDemande.set(email, Date.now());
}

/** Message d'erreur de la page (hors annonceur de navigation de Next.js). */
export const alerte = (page: Page) => page.locator('main [role="alert"]');
