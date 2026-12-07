// Message du CSE (migration 21) : l'admin publie, modifie et retire le bandeau de
// l'accueil ; les membres du CSE le voient au-dessus de « Vos applications », jamais
// ceux d'un autre CSE (super-admin compris : lecture filtrée sur le CSE de l'adresse).
// Chaque test simule sa propre IP (limite de 20 essais par heure : voir 04-adhesion).
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const B = `http://demo-b.${ROOT_DOMAIN}`;
const n = Date.now();

const depuisIp = (page: Page, ip: string) => page.setExtraHTTPHeaders({ "x-forwarded-for": ip });

async function seConnecter(page: Page, origine: string, email: string) {
  await demanderConnexion(page, origine, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

const champ = (page: Page) => page.getByLabel("Message aux salariés");

test("l'admin publie un message : bandeau sur l'accueil du CSE, au-dessus des applications ; puis le retire", async ({ page, browser }) => {
  await depuisIp(page, "10.14.0.1");
  await seConnecter(page, A, "admin@demo-a.test");
  // Sans message : pas de bandeau.
  await expect(page.getByRole("heading", { name: "Vos applications" })).toBeVisible();
  await expect(page.getByTestId("annonce")).toHaveCount(0);

  await page.goto(`${A}/admin/annonce`);
  await expect(page.getByTestId("annonce-etat")).toHaveText("Le bandeau n'apparaît pas sur l'accueil.");
  const message = `Fermeture du CSE le 24/12 (${n}).\nBonnes fêtes à tous !`;
  await champ(page).fill(message);
  await expect(page.locator("#compteur-annonce")).toHaveText(`${message.length} / 500 caractères`);
  await page.getByRole("button", { name: "Publier sur l'accueil" }).click();
  await expect(page.getByTestId("annonce-resultat")).toHaveText("Message publié : il s'affiche sur l'accueil du CSE.");
  await expect(page.getByTestId("annonce-etat")).toContainText("par Admin Démo A");

  // Un membre du CSE voit le bandeau, au-dessus de « Vos applications », sauts de ligne gardés.
  const membre = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const pm = await membre.newPage();
  await depuisIp(pm, "10.14.0.2");
  await seConnecter(pm, A, "membre@demo-a.test");
  const bandeau = pm.getByTestId("annonce");
  await expect(bandeau).toBeVisible();
  await expect(bandeau.getByRole("heading", { name: "Message du CSE" })).toBeVisible();
  expect(await pm.getByTestId("annonce-message").innerText()).toBe(message);
  const yBandeau = (await bandeau.boundingBox())!.y;
  const yApplications = (await pm.getByRole("heading", { name: "Vos applications" }).boundingBox())!.y;
  expect(yBandeau).toBeLessThan(yApplications);
  await capturer(pm, "14-accueil-annonce");

  // Modification.
  await champ(page).fill(`Nouveau message ${n}`);
  const maj = page.getByRole("button", { name: "Mettre à jour le message" });
  await maj.click();
  // Le message de résultat est déjà affiché (publication précédente) : on attend que la page
  // ait relu le nouveau message enregistré (bouton désactivé : texte identique à l'enregistré).
  await expect(maj).toBeDisabled();
  await expect(page.getByTestId("annonce-resultat")).toHaveText("Message publié : il s'affiche sur l'accueil du CSE.");
  await pm.reload();
  await expect(pm.getByTestId("annonce-message")).toHaveText(`Nouveau message ${n}`);

  // Trop long : refusé.
  await champ(page).fill("x".repeat(501));
  await expect(page.getByRole("button", { name: "Mettre à jour le message" })).toBeDisabled();

  // Retrait : le bandeau disparaît.
  await page.getByRole("button", { name: "Retirer le message" }).click();
  await expect(page.getByTestId("annonce-resultat")).toHaveText("Message retiré : le bandeau n'apparaît plus sur l'accueil.");
  await expect(page.getByTestId("annonce-etat")).toHaveText("Le bandeau n'apparaît pas sur l'accueil.");
  await pm.reload();
  await expect(pm.getByRole("heading", { name: "Vos applications" })).toBeVisible();
  await expect(pm.getByTestId("annonce")).toHaveCount(0);
  await membre.close();
});

test("message d'un CSE : invisible sur un autre CSE (super-admin compris) et pour un visiteur", async ({ page, browser }) => {
  await depuisIp(page, "10.14.0.3");
  await seConnecter(page, B, "admin@demo-b.test");
  await page.goto(`${B}/admin/annonce`);
  await champ(page).fill(`Message de demo-b ${n}`);
  await page.getByRole("button", { name: "Publier sur l'accueil" }).click();
  await expect(page.getByTestId("annonce-resultat")).toBeVisible();
  await page.goto(B);
  await expect(page.getByTestId("annonce-message")).toHaveText(`Message de demo-b ${n}`);

  // Super-admin, admin de demo-a : la RLS lui ouvre demo-b, l'accueil de demo-a ne montre rien de demo-b.
  const autre = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const ps = await autre.newPage();
  await depuisIp(ps, "10.14.0.4");
  await seConnecter(ps, A, "super@demo-a.test");
  await expect(ps.getByRole("heading", { name: "Vos applications" })).toBeVisible();
  await expect(ps.getByText(`Message de demo-b ${n}`)).toHaveCount(0);
  await autre.close();

  // Visiteur non connecté sur demo-b : pas de bandeau.
  const visiteur = await browser.newContext({ locale: "fr-FR" });
  const pv = await visiteur.newPage();
  await pv.goto(B);
  await expect(pv.getByRole("link", { name: "Se connecter" })).toBeVisible();
  await expect(pv.getByTestId("annonce")).toHaveCount(0);
  await visiteur.close();

  // Nettoyage : les autres tests voient l'accueil sans bandeau.
  await page.goto(`${B}/admin/annonce`);
  await page.getByRole("button", { name: "Retirer le message" }).click();
  await expect(page.getByTestId("annonce-resultat")).toBeVisible();
});
