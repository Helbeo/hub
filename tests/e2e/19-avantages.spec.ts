// Brique « Mes avantages » (migration 26) : l'admin publie un avantage (catégorie, code
// promo, lien, date de fin) ; un membre le voit sur l'accueil, dans la section « Mes
// avantages », à part des applications (jamais une tuile), puis sur /avantages ; l'admin le
// modifie puis le supprime. demo-b (brique non activée) : ni section, ni page, ni admin.
// Chaque test simule sa propre IP (limite de 20 essais par heure).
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

/** Date AAAA-MM-JJ dans N jours (heure de Paris). */
function dansJours(jours: number): string {
  const d = new Date(Date.now() + jours * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

test("l'admin publie un avantage, un membre le voit dans « Mes avantages », l'admin le modifie puis le supprime", async ({ page, browser }) => {
  const titre = `-20 % au cinéma ${n}`;
  await depuisIp(page, "10.19.0.1");
  await seConnecter(page, A, "admin@demo-a.test");

  // Publication depuis l'administration.
  await page.goto(`${A}/admin/avantages`);
  await page.getByRole("link", { name: "Nouvel avantage" }).click();
  await page.getByLabel("Titre").fill(titre);
  await page.getByLabel("Billetterie").check();
  await page.getByLabel(/Description/).fill("Sur présentation de la carte du CSE.");
  await page.getByLabel(/Code promo/).fill("CINE20");
  await page.getByLabel(/Valable jusqu/).fill(dansJours(30));
  await page.getByLabel(/Lien vers l/).fill("https://cinema.example.fr/cse");
  await page.getByRole("button", { name: "Publier l'avantage" }).click();
  await page.waitForURL(`${A}/admin/avantages`);
  const ligne = page.getByTestId("avantage-admin").filter({ hasText: titre });
  await expect(ligne).toContainText("Billetterie · code CINE20");

  // Un membre voit l'avantage sur l'accueil, sous « Vos applications », hors des tuiles.
  const membre = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const pm = await membre.newPage();
  await depuisIp(pm, "10.19.0.2");
  await seConnecter(pm, A, "membre@demo-a.test");
  const section = pm.getByTestId("section-avantages");
  await expect(section.getByRole("heading", { name: "Mes avantages" })).toBeVisible();
  const carte = section.getByTestId("avantage").filter({ hasText: titre });
  await expect(carte).toBeVisible();
  await expect(carte.getByTestId("categorie-avantage")).toHaveText("Billetterie");
  await expect(carte.getByTestId("code-promo")).toHaveText("CINE20");
  const lien = carte.getByTestId("lien-avantage");
  await expect(lien).toHaveAttribute("href", "https://cinema.example.fr/cse");
  await expect(lien).toHaveAttribute("target", "_blank");
  await expect(lien).toHaveAttribute("rel", "noopener noreferrer");
  await expect(pm.getByTestId("nom-module")).toHaveText(["Kollex", "PRONOS", "Boîte à idées", "Sondages", "Petites annonces"]);
  const yApplications = (await pm.getByRole("heading", { name: "Vos applications" }).boundingBox())!.y;
  const yAvantages = (await section.getByRole("heading", { name: "Mes avantages" }).boundingBox())!.y;
  expect(yApplications).toBeLessThan(yAvantages);
  await capturer(pm, "19-accueil-avantages");

  // Page complète, rangée par catégorie.
  await section.getByTestId("voir-avantages").click();
  await pm.waitForURL(`${A}/avantages`);
  await expect(pm.getByRole("heading", { name: "Mes avantages", level: 1 })).toBeVisible();
  const billetterie = pm.getByTestId("categorie").filter({ has: pm.getByRole("heading", { name: "Billetterie" }) });
  await expect(billetterie.getByTestId("avantage").filter({ hasText: titre })).toBeVisible();
  await expect(pm.getByRole("link", { name: "Gérer les avantages" })).toHaveCount(0);
  await capturer(pm, "19-page-avantages");

  // Le membre n'a pas accès à l'administration.
  await pm.goto(`${A}/admin/avantages`);
  await expect(pm.getByRole("heading", { name: "Avantages", exact: true })).toHaveCount(0);

  // Modification par l'admin.
  await ligne.click();
  // Formulaire visible seulement (Next 16 garde la page « Nouvel avantage » masquée dans le DOM).
  await page.getByRole("textbox", { name: /Code promo/ }).fill("CINE25");
  await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(page.getByTestId("avantage-resultat")).toHaveText("Avantage enregistré.");
  await pm.goto(`${A}/avantages`);
  await expect(pm.getByTestId("avantage").filter({ hasText: titre }).getByTestId("code-promo")).toHaveText("CINE25");

  // Suppression avec confirmation.
  await page.getByRole("button", { name: "Supprimer l'avantage" }).click();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await page.waitForURL(`${A}/admin/avantages`);
  await expect(page.getByTestId("avantage-admin").filter({ hasText: titre })).toHaveCount(0);
  await pm.goto(`${A}/avantages`);
  await expect(pm.getByTestId("avantage").filter({ hasText: titre })).toHaveCount(0);
  await membre.close();
});

test("demo-b (brique non activée) : ni section sur l'accueil, ni page /avantages, ni administration", async ({ page }) => {
  await depuisIp(page, "10.19.0.3");
  await seConnecter(page, B, "membre@demo-b.test");
  await expect(page.getByRole("heading", { name: "Vos applications" })).toBeVisible();
  await expect(page.getByTestId("section-avantages")).toHaveCount(0);
  await page.goto(`${B}/avantages`);
  await expect(page.getByRole("heading", { name: "Mes avantages" })).toHaveCount(0);
  await expect(page.getByTestId("avantage")).toHaveCount(0);
});

test("visiteur : /avantages introuvable, sans contenu de la brique", async ({ page }) => {
  await depuisIp(page, "10.19.0.4");
  await page.goto(`${A}/avantages`);
  await expect(page.getByRole("heading", { name: "Mes avantages" })).toHaveCount(0);
  await expect(page.getByTestId("section-avantages")).toHaveCount(0);
});
