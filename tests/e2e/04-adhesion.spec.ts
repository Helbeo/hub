// Adhésion à un CSE (T5b), avec la boîte Mailpit de la base locale.
// Chaque test simule sa propre IP (en-tête x-forwarded-for, conservé par Next.js hors
// Vercel) : la limite de 20 essais par heure ne mélange pas les tests.
// Les invitations du seed (demo-b) ne servent qu'une fois : en local, « npm run db:reset »
// avant de relancer. Les adresses « par domaine » sont uniques à chaque exécution.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { alerte, demanderConnexion, dernierEmail, nombreEmails, viderBoite } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const B = `http://demo-b.${ROOT_DOMAIN}`;
const n = Date.now();

const connecte = (page: Page) => page.getByTestId("connecte");
const sessionCookies = async (context: BrowserContext) =>
  (await context.cookies()).filter((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));
const cookieInvitation = async (context: BrowserContext) =>
  (await context.cookies()).find((c) => c.name === "hub_invitation");

/** Toutes les requêtes de cette page viennent de cette IP (simulée). */
const depuisIp = (page: Page, ip: string) => page.setExtraHTTPHeaders({ "x-forwarded-for": ip });

/** Saisit le code du dernier e-mail reçu par cette adresse. */
async function saisirCode(page: Page, email: string) {
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
}

test("domaine autorisé : nouvelle adresse @demo-a.test → e-mail → /bienvenue → membre", async ({ page }) => {
  await depuisIp(page, "10.5.0.1");
  const email = `nouveau.salarie-${n}@demo-a.test`;
  const debut = Date.now();
  await demanderConnexion(page, A, email);
  expect(Date.now() - debut, "délai minimal de l'étape 1").toBeGreaterThanOrEqual(1_500);

  // Compte tout juste créé par le serveur (confirmé) : même modèle de connexion.
  const { lien, sujet } = await dernierEmail(email);
  expect(sujet).toBe("Votre lien de connexion");
  expect(lien.startsWith(`${A}/auth/confirmer?token_hash=`)).toBe(true);
  await page.goto(lien);
  await page.getByRole("button", { name: "Me connecter" }).click();

  await expect(page).toHaveURL(`${A}/bienvenue`);
  await expect(page.getByLabel("Nom affiché")).toHaveValue(`Nouveau Salarie-${n}`);
  await capturer(page, "06-bienvenue");
  await page.getByRole("button", { name: "Rejoindre CSE Démo A" }).click();
  await expect(connecte(page)).toHaveText(`Connecté : Nouveau Salarie-${n} (membre)`);
  await expect(page.getByRole("link", { name: "Administration" })).toHaveCount(0);
});

test("code d'invitation : /rejoindre → connexion → /bienvenue (nom personnalisé) → membre de demo-b", async ({ page }) => {
  await depuisIp(page, "10.5.0.2");
  await page.goto(`${B}/rejoindre?code=demb-2345`);
  await expect(page).toHaveURL(`${B}/connexion`);
  await expect(page.getByRole("status")).toHaveText("Invitation reçue : saisissez votre adresse e-mail pour continuer.");

  // Cookie httpOnly, propre au sous-domaine, 30 minutes ; le code n'est pas dans l'adresse.
  const c = await cookieInvitation(page.context());
  expect(c?.value).toBe("DEMB-2345");
  expect(c?.httpOnly).toBe(true);
  expect(c?.sameSite).toBe("Lax");
  expect(c?.domain).toBe(`demo-b.localhost`);
  expect(c!.expires * 1000 - Date.now()).toBeGreaterThan(29 * 60_000);
  expect(c!.expires * 1000 - Date.now()).toBeLessThanOrEqual(30 * 60_000 + 5_000);

  const email = `invite-code-${n}@exterieur.test`;
  await demanderConnexion(page, B, email);
  const { lien } = await dernierEmail(email);
  expect(lien).not.toContain("DEMB");
  await saisirCode(page, email);

  await expect(page).toHaveURL(`${B}/bienvenue`);
  await page.getByLabel("Nom affiché").fill("  Camille Invitée  ");
  await page.getByRole("button", { name: "Rejoindre CSE Démo B" }).click();
  await expect(connecte(page)).toHaveText("Connecté : Camille Invitée (membre)");
  expect(await cookieInvitation(page.context())).toBeUndefined();
});

test("invitation nominative : invite@exterieur.test rejoint demo-b ; nom invalide refusé sur place", async ({ page }) => {
  await depuisIp(page, "10.5.0.3");
  const email = "invite@exterieur.test";
  await demanderConnexion(page, B, email);
  await saisirCode(page, email);
  await expect(page).toHaveURL(`${B}/bienvenue`);
  await expect(page.getByLabel("Nom affiché")).toHaveValue("Invite");

  // Nom trop long (la limite du champ est retirée pour l'essai) : message, toujours connecté.
  await page.getByLabel("Nom affiché").evaluate((el) => el.removeAttribute("maxlength"));
  await page.getByLabel("Nom affiché").fill("x".repeat(61));
  await page.getByRole("button", { name: "Rejoindre CSE Démo B" }).click();
  await expect(page).toHaveURL(`${B}/bienvenue?erreur=nom`);
  await expect(alerte(page)).toHaveText("Nom affiché invalide : 1 à 60 caractères, sans retour à la ligne.");
  expect(await sessionCookies(page.context())).not.toHaveLength(0);

  await page.getByLabel("Nom affiché").fill("Invité Nominatif");
  await page.getByRole("button", { name: "Rejoindre CSE Démo B" }).click();
  await expect(connecte(page)).toHaveText("Connecté : Invité Nominatif (membre)");
});

test("adresse non autorisée : même message, même délai, aucun e-mail", async ({ page }) => {
  await depuisIp(page, "10.5.0.4");
  const email = `inconnu-${n}@ailleurs.test`;
  const debut = Date.now();
  await demanderConnexion(page, A, email);
  expect(Date.now() - debut, "délai minimal de l'étape 1").toBeGreaterThanOrEqual(1_500);
  await page.waitForTimeout(2_000);
  expect(await nombreEmails(email)).toBe(0);
  // Un code au bon format mais faux ne crée pas non plus de compte.
  await page.goto(`${B}/rejoindre?code=ZZZZ-ZZZZ`);
  const email2 = `faux-code-${n}@demo-b.test`;
  await demanderConnexion(page, B, email2);
  await page.waitForTimeout(2_000);
  expect(await nombreEmails(email2)).toBe(0);
});

test("limite : le 21e essai de l'heure depuis la même IP n'envoie aucun e-mail ; une autre IP, si", async ({ page }) => {
  test.setTimeout(180_000);
  await depuisIp(page, "10.5.0.5");
  const membre = "membre@demo-a.test";
  // 19 essais avec des adresses inconnues, puis le 20e avec un compte existant : e-mail envoyé.
  for (let i = 1; i <= 19; i++) await demanderConnexion(page, A, `essai-${i}-${n}@ailleurs.test`);
  await demanderConnexion(page, A, membre);
  await dernierEmail(membre);
  // 21e : plus rien, même pour un compte existant.
  await demanderConnexion(page, A, membre);
  await page.waitForTimeout(2_000);
  expect(await nombreEmails(membre)).toBe(0);
  // Même IP, autre CSE : compté à part.
  await demanderConnexion(page, B, "membre@demo-b.test");
  await dernierEmail("membre@demo-b.test");
  // Autre IP, même CSE : e-mail envoyé.
  await depuisIp(page, "10.5.0.6");
  await demanderConnexion(page, A, membre);
  await dernierEmail(membre);
});

test("code d'invitation faux, compte existant sans CSE : refus « code invalide » et déconnexion", async ({ page }) => {
  await depuisIp(page, "10.5.0.7");
  await page.goto(`${B}/rejoindre?code=ZZZZ-ZZZZ`);
  await demanderConnexion(page, B, "sans-cse@hub.test");
  await saisirCode(page, "sans-cse@hub.test");
  await expect(page).toHaveURL(`${B}/bienvenue`);
  await page.getByRole("button", { name: "Rejoindre CSE Démo B" }).click();
  await expect(alerte(page)).toHaveText("Code d'invitation invalide, expiré ou déjà utilisé. Demandez un nouveau lien à votre CSE.");
  expect(await sessionCookies(page.context())).toHaveLength(0);
  expect(await cookieInvitation(page.context())).toBeUndefined();
});

test("/rejoindre : code mal formé → message, aucun cookie", async ({ page }) => {
  for (const code of ["DEMO-2345", "abc", "", "DEMB-2345&x=1"]) {
    await page.goto(`${B}/rejoindre?code=${encodeURIComponent(code)}`);
    await expect(page).toHaveURL(`${B}/connexion?erreur=invitation`);
    await expect(alerte(page)).toHaveText("Lien d'invitation invalide. Vérifiez le lien reçu de votre CSE.");
    expect(await cookieInvitation(page.context())).toBeUndefined();
  }
});

test("accueil : lien « Administration » pour un admin", async ({ page }) => {
  await depuisIp(page, "10.5.0.8");
  await viderBoite("admin@demo-a.test");
  await demanderConnexion(page, A, "admin@demo-a.test");
  await saisirCode(page, "admin@demo-a.test");
  await expect(connecte(page)).toHaveText("Connecté : Admin Démo A (admin)");
  await expect(page.getByRole("link", { name: "Administration" })).toHaveAttribute("href", "/admin/invitations");
});
