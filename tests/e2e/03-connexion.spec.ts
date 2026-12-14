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

test("code à 8 chiffres saisi sur /connexion", async ({ page }) => {
  await demanderConnexion(page, B, ADMIN_B);
  const { code } = await dernierEmail(ADMIN_B);
  await page.getByLabel("Code reçu par e-mail").fill(code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await expect(connecte(page)).toHaveText("Connecté : Admin Démo B (admin)");
});

test("code faux : refusé, toujours déconnecté", async ({ page }) => {
  await demanderConnexion(page, A, MEMBRE_A);
  await page.getByLabel("Code reçu par e-mail").fill("00000000");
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

/** Toutes les requêtes de cette page viennent de cette IP (simulée) : la limite de 20 essais ne mélange pas les tests. */
const depuisIp = (page: Page, ip: string) => page.setExtraHTTPHeaders({ "x-forwarded-for": ip });

/** Étape 1 chronométrée : de l'envoi du formulaire à la réponse de l'action (T6d). */
async function chronometrer(page: Page, origine: string, email: string) {
  await viderBoite(email);
  await page.goto(`${origine}/connexion`);
  await page.getByLabel("Adresse e-mail").fill(email);
  const reponse = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/connexion");
  const debut = Date.now();
  await page.getByRole("button", { name: "Recevoir un lien de connexion" }).click();
  const r = await reponse;
  const duree = Date.now() - debut;
  const message = page.getByRole("status");
  await expect(message).toContainText("Si un compte existe pour cette adresse, un e-mail vient d'être envoyé");
  return {
    duree,
    vue: {
      statut: r.status(),
      url: page.url(),
      message: await message.textContent(),
      cookieAdresse: (await page.context().cookies()).some((c) => c.name === "hub_connexion_email"),
    },
  };
}

test("T6d — sur demo-b : adresse inconnue, membre de demo-a et membre de demo-b → même réponse, 1,5 à 3 s ; e-mail pour le seul membre de demo-b", async ({ page }) => {
  test.setTimeout(60_000);
  await depuisIp(page, "10.3.0.1");
  // Le serveur d'auth refuse deux e-mails au même compte à moins d'1 s (tests précédents).
  await page.waitForTimeout(1_500);
  const cas = [
    { nom: "adresse inconnue", email: `inconnue-${Date.now()}@ailleurs.test`, recoit: false },
    { nom: "membre de demo-a (autre CSE)", email: MEMBRE_A, recoit: false },
    { nom: "membre de demo-b (légitime)", email: ADMIN_B, recoit: true },
  ];
  const vues = [];
  for (const c of cas) {
    const { duree, vue } = await chronometrer(page, B, c.email);
    expect(duree, `${c.nom} : délai`).toBeGreaterThanOrEqual(1_500);
    expect(duree, `${c.nom} : délai`).toBeLessThanOrEqual(3_000);
    expect(vue.url, c.nom).toBe(`${B}/connexion?etape=code`);
    expect(vue.cookieAdresse, c.nom).toBe(true);
    vues.push(vue);
    if (c.nom.startsWith("membre de demo-a")) await capturer(page, "05-autre-cse-reponse-neutre");
    await page.context().clearCookies();
  }
  // Rien d'observable ne distingue les trois cas.
  expect(vues[1]).toEqual(vues[0]);
  expect(vues[2]).toEqual(vues[0]);

  // Seul le membre légitime reçoit l'e-mail (envoyé après la réponse).
  const { lien } = await dernierEmail(ADMIN_B);
  expect(lien.startsWith(`${B}/auth/confirmer?`)).toBe(true);
  await page.waitForTimeout(2_000);
  expect(await nombreEmails(MEMBRE_A)).toBe(0);
  expect(await nombreEmails(cas[0].email)).toBe(0);
});

test("T6d — cas inverse : le membre de demo-a reçoit toujours son e-mail sur demo-a", async ({ page }) => {
  await depuisIp(page, "10.3.0.2");
  await demanderConnexion(page, A, MEMBRE_A);
  const { code } = await dernierEmail(MEMBRE_A);
  await page.getByLabel("Code reçu par e-mail").fill(code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await expect(connecte(page)).toHaveText("Connecté : Membre Démo A (membre)");
});

test("T6d — code de demo-a saisi sur demo-b : même refus qu'un code faux, aucune session", async ({ page }) => {
  await depuisIp(page, "10.3.0.3");
  await demanderConnexion(page, A, MEMBRE_A);
  const { code } = await dernierEmail(MEMBRE_A);
  await page.context().clearCookies();
  // Sur demo-b, l'adresse ne déclenche aucun e-mail ; on y saisit le code reçu de demo-a.
  await demanderConnexion(page, B, MEMBRE_A);
  await page.getByLabel("Code reçu par e-mail").fill(code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await expect(alerte(page)).toHaveText("Code incorrect ou expiré. Vérifiez le dernier e-mail reçu.");
  await expect(page).toHaveURL(`${B}/connexion?etape=code&erreur=code`);
  await expect(page.locator("main")).not.toContainText("Démo A");
  expect(await sessionCookies(page.context())).toHaveLength(0);
});

test("T6d — lien de demo-a ouvert sur demo-b : même refus qu'un lien invalide, aucune session", async ({ page }) => {
  await depuisIp(page, "10.3.0.4");
  await demanderConnexion(page, A, MEMBRE_A);
  const { lien } = await dernierEmail(MEMBRE_A);
  await page.context().clearCookies();
  await page.goto(lien.replace(A, B));
  await page.getByRole("button", { name: "Me connecter" }).click();
  await expect(page).toHaveURL(`${B}/auth/confirmer?erreur=lien`);
  await expect(page.locator("main")).toContainText("Ce lien n'est plus valable (déjà utilisé ou expiré). Demandez un nouveau lien.");
  await expect(page.locator("main")).not.toContainText("Démo A");
  expect(await sessionCookies(page.context())).toHaveLength(0);
});

test("T6d — session d'un autre CSE (cookies recopiés) : encadré neutre, sans le nom de l'autre CSE", async ({ page, context }) => {
  await depuisIp(page, "10.3.0.5");
  await demanderConnexion(page, A, MEMBRE_A);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(MEMBRE_A)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await expect(connecte(page)).toHaveText("Connecté : Membre Démo A (membre)");
  const session = (await context.cookies(A)).filter((k) => k.name.startsWith("sb-"));
  await context.addCookies(session.map((k) => ({ ...k, domain: "demo-b.localhost" })));

  for (const chemin of ["/", "/bienvenue", "/connexion"]) {
    const html = await (await page.goto(`${B}${chemin}`))!.text();
    await expect(page.getByRole("heading", { level: 1, name: "Ce compte n'a pas accès à ce CSE." }), chemin).toBeVisible();
    expect(html, chemin).not.toContain("Démo A");
    expect(html, chemin).not.toContain("demo-a");
  }
  await capturer(page, "05-sans-acces");
  await page.getByRole("button", { name: "Me déconnecter" }).click();
  await expect(page.getByRole("link", { name: "Se connecter" })).toBeVisible();
  expect((await context.cookies(B)).filter((k) => k.name.startsWith("sb-"))).toHaveLength(0);
});

test("T6d — compte existant sans CSE et sans droit sur demo-a : aucun e-mail, même message", async ({ page }) => {
  await depuisIp(page, "10.3.0.6");
  await demanderConnexion(page, A, "sans-cse@hub.test");
  await page.waitForTimeout(2_000);
  expect(await nombreEmails("sans-cse@hub.test")).toBe(0);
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
