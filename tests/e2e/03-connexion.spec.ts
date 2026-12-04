// Connexion par lien magique et par code (T4), avec la boîte Mailpit de la base locale.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { alerte, demanderConnexion, dernierEmail, nombreEmails, viderBoite } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const B = `http://demo-b.${ROOT_DOMAIN}`;
const MEMBRE_A = "membre@demo-a.test";
const ADMIN_B = "admin@demo-b.test";

const connecte = (page: Page) => page.getByTestId("connecte");
const sessionCookies = async (context: BrowserContext) =>
  (await context.cookies()).filter((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));

test("lien de l'e-mail puis bouton « Me connecter »", async ({ page }) => {
  await page.goto(`${A}/connexion`);
  await capturer(page, "01-connexion-etape-1-email");
  await demanderConnexion(page, A, MEMBRE_A);
  await capturer(page, "02-connexion-etape-2-code");

  const { lien, sujet } = await dernierEmail(MEMBRE_A);
  expect(sujet).toBe("Votre lien de connexion");
  expect(lien.startsWith(`${A}/auth/confirmer?token_hash=`)).toBe(true);

  await page.goto(lien);
  await expect(page.getByRole("button", { name: "Me connecter" })).toBeVisible();
  await capturer(page, "03-auth-confirmer");
  await page.getByRole("button", { name: "Me connecter" }).click();
  await expect(connecte(page)).toHaveText("Connecté : Membre Démo A (membre)");
  await capturer(page, "04-accueil-connecte");
});

test("code à 6 chiffres saisi sur /connexion", async ({ page }) => {
  await demanderConnexion(page, B, ADMIN_B);
  const { code } = await dernierEmail(ADMIN_B);
  await page.getByLabel("Code reçu par e-mail").fill(code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await expect(connecte(page)).toHaveText("Connecté : Admin Démo B (admin)");
});

test("code faux : refusé, toujours déconnecté", async ({ page }) => {
  await demanderConnexion(page, A, MEMBRE_A);
  await page.getByLabel("Code reçu par e-mail").fill("000000");
  await page.getByRole("button", { name: "Me connecter" }).click();
  await expect(alerte(page)).toContainText("Code incorrect ou expiré");
  expect(await sessionCookies(page.context())).toHaveLength(0);
});

test("ouvrir le lien sans cliquer ne connecte pas et ne consomme pas le lien", async ({ page, request }) => {
  await demanderConnexion(page, A, MEMBRE_A);
  const { lien } = await dernierEmail(MEMBRE_A);

  // Un filtre anti-phishing ouvre le lien (GET), puis la personne aussi, sans cliquer.
  // (Node ne résout pas *.localhost : appel sur localhost avec l'en-tête Host du CSE.)
  const u = new URL(lien);
  const filtre = await request.get(`http://${ROOT_DOMAIN}${u.pathname}${u.search}`, { headers: { Host: u.host } });
  expect(filtre.status()).toBe(200);
  expect(await filtre.text()).toContain("Me connecter");
  await page.goto(lien);
  await page.goto(`${A}/`);
  await expect(page.getByRole("link", { name: "Se connecter" })).toBeVisible();
  expect(await sessionCookies(page.context())).toHaveLength(0);

  // Le lien est toujours valable : le clic connecte.
  await page.goto(lien);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await expect(connecte(page)).toHaveText("Connecté : Membre Démo A (membre)");

  // Il ne sert qu'une fois.
  await page.goto(lien);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await expect(alerte(page)).toContainText("Ce lien n'est plus valable");
});

test("autre appareil : lien demandé ici, ouvert et cliqué dans un autre navigateur (sans PKCE)", async ({ page, browser }) => {
  await demanderConnexion(page, A, MEMBRE_A);
  // Aucun « code verifier » PKCE n'a été déposé dans le navigateur qui a demandé le lien.
  expect((await page.context().cookies()).filter((c) => c.name.includes("code-verifier"))).toHaveLength(0);
  const { lien } = await dernierEmail(MEMBRE_A);

  const autre = await browser.newContext(); // cookies vides
  const page2 = await autre.newPage();
  await page2.goto(lien);
  await page2.getByRole("button", { name: "Me connecter" }).click();
  await expect(connecte(page2)).toHaveText("Connecté : Membre Démo A (membre)");
  await autre.close();

  // Le premier navigateur, lui, n'est pas connecté.
  await page.goto(`${A}/`);
  await expect(page.getByRole("link", { name: "Se connecter" })).toBeVisible();
});

test("autre appareil : code saisi dans un navigateur qui n'a gardé que l'adresse", async ({ page, browser }) => {
  await demanderConnexion(page, A, MEMBRE_A);
  const { code } = await dernierEmail(MEMBRE_A);
  // Seul le cookie de l'adresse (étape 2) est repris : aucun autre état n'est nécessaire.
  const adresse = (await page.context().cookies()).filter((c) => c.name === "hub_connexion_email");
  expect(adresse).toHaveLength(1);

  const autre = await browser.newContext();
  await autre.addCookies(adresse);
  const page2 = await autre.newPage();
  await page2.goto(`${A}/connexion?etape=code`);
  await page2.getByLabel("Code reçu par e-mail").fill(code);
  await page2.getByRole("button", { name: "Me connecter" }).click();
  await expect(connecte(page2)).toHaveText("Connecté : Membre Démo A (membre)");
  await autre.close();
});

test("adresse inconnue : même message, aucun e-mail", async ({ page }) => {
  // Hors du domaine autorisé de demo-a (T5b : une adresse @demo-a.test reçoit un compte).
  const inconnue = "personne@ailleurs.test";
  await viderBoite(inconnue);
  await demanderConnexion(page, A, inconnue);
  await page.waitForTimeout(1_500);
  expect(await nombreEmails(inconnue)).toBe(0);
});

test("membre de demo-a qui se connecte sur demo-b : « autre CSE », puis déconnecté sur demo-b", async ({ page }) => {
  await demanderConnexion(page, B, MEMBRE_A);
  const { lien } = await dernierEmail(MEMBRE_A);
  expect(lien.startsWith(`${B}/auth/confirmer?`)).toBe(true);
  await page.goto(lien);
  await page.getByRole("button", { name: "Me connecter" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Votre compte appartient au CSE Démo A");
  await expect(page.getByRole("link", { name: /Aller sur l'espace de CSE Démo A/ })).toHaveAttribute("href", `${A}/connexion`);
  await capturer(page, "05-autre-cse");

  expect(await sessionCookies(page.context())).toHaveLength(0);
  await page.goto(`${B}/`);
  await expect(page.getByRole("link", { name: "Se connecter" })).toBeVisible();
});

test("compte sans CSE, non autorisé : /bienvenue, puis refus de join_org et déconnexion (T5b)", async ({ page }) => {
  await demanderConnexion(page, A, "sans-cse@hub.test");
  const { code } = await dernierEmail("sans-cse@hub.test");
  await page.getByLabel("Code reçu par e-mail").fill(code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await expect(page).toHaveURL(`${A}/bienvenue`);
  await page.getByRole("button", { name: "Rejoindre CSE Démo A" }).click();
  await expect(alerte(page)).toHaveText(
    "Votre adresse ne permet pas de rejoindre ce CSE. Demandez un code d'invitation à votre CSE.",
  );
  await capturer(page, "07-adhesion-refusee");
  expect(await sessionCookies(page.context())).toHaveLength(0);
});

test("cookie de session : httpOnly, SameSite=Lax, limité au sous-domaine ; déconnexion locale", async ({ page }) => {
  // Connexion sur demo-a (membre A) puis sur demo-b (admin B), dans le même navigateur.
  await demanderConnexion(page, A, MEMBRE_A);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(MEMBRE_A)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await expect(connecte(page)).toBeVisible();

  const cookies = await sessionCookies(page.context());
  expect(cookies.length).toBeGreaterThan(0);
  for (const c of cookies) {
    expect(c.domain, "host-only : pas de domaine parent").toBe(`demo-a.localhost`);
    expect(c.httpOnly).toBe(true);
    expect(c.sameSite).toBe("Lax");
  }

  // La session de demo-a n'est pas envoyée à demo-b.
  await page.goto(`${B}/`);
  await expect(page.getByRole("link", { name: "Se connecter" })).toBeVisible();

  await demanderConnexion(page, B, ADMIN_B);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(ADMIN_B)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await expect(connecte(page)).toHaveText("Connecté : Admin Démo B (admin)");

  // Déconnexion sur demo-b : demo-a reste connecté.
  await page.getByRole("button", { name: "Me déconnecter" }).click();
  await expect(page.getByRole("link", { name: "Se connecter" })).toBeVisible();
  await page.goto(`${A}/`);
  await expect(connecte(page)).toHaveText("Connecté : Membre Démo A (membre)");

  // Déconnexion sur demo-a.
  await page.getByRole("button", { name: "Me déconnecter" }).click();
  await expect(page.getByRole("link", { name: "Se connecter" })).toBeVisible();
  expect(await sessionCookies(page.context())).toHaveLength(0);
});
