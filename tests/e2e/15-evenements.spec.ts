// Événements du CSE (migration 20) : l'admin crée un événement (image, date, lieu,
// inscriptions ouvertes), un membre s'inscrit puis se désinscrit depuis l'accueil, l'admin
// voit la liste des inscrits, ferme les inscriptions, puis supprime l'événement. Un autre
// CSE ne voit rien. Chaque test simule sa propre IP (limite de 20 essais par heure).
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

/** Petite image PNG (8 × 8 pixels) pour le champ « Image mise en avant ». */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGNwODABK2IYWhIA/wJkAdfDNp0AAAAASUVORK5CYII=", "base64");

test("l'admin crée un événement, un membre s'inscrit, l'admin voit les inscrits puis supprime", async ({ page, browser }) => {
  const titre = `Repas de Noël ${n}`;
  await depuisIp(page, "10.15.0.1");
  await seConnecter(page, A, "admin@demo-a.test");

  // Création, avec image et inscriptions ouvertes.
  await page.goto(`${A}/admin/evenements`);
  await page.getByRole("link", { name: "Nouvel événement" }).click();
  await page.getByLabel("Titre").fill(titre);
  await page.getByLabel("Date").fill(dansJours(10));
  await page.getByLabel("Heure").fill("19:30");
  await page.getByLabel("Lieu").fill("Salle des fêtes");
  await page.getByLabel(/Description/).fill("Apéritif, repas et animation.");
  await page.locator("#image-evenement").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("apercu-image")).toBeVisible();
  await page.getByTestId("case-inscriptions").check();
  await page.getByRole("button", { name: "Publier l'événement" }).click();
  await page.waitForURL(`${A}/admin/evenements`);
  const ligne = page.getByTestId("evenement-admin").filter({ hasText: titre });
  await expect(ligne.getByTestId("etat-inscriptions")).toHaveText("Inscriptions ouvertes · Aucun inscrit");

  // Un membre du CSE voit l'événement sous « Vos applications », avec son image, et s'inscrit.
  const membre = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const pm = await membre.newPage();
  await depuisIp(pm, "10.15.0.2");
  await seConnecter(pm, A, "membre@demo-a.test");
  const carte = pm.getByTestId("evenement").filter({ hasText: titre });
  await expect(carte).toBeVisible();
  await expect(carte).toContainText("Salle des fêtes");
  await expect(carte).toContainText("19 h 30");
  await expect(carte.locator("img")).toHaveJSProperty("complete", true);
  expect(await carte.locator("img").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  const yEvenements = (await pm.getByRole("heading", { name: "Événements" }).boundingBox())!.y;
  const yApplications = (await pm.getByRole("heading", { name: "Vos applications" }).boundingBox())!.y;
  expect(yApplications).toBeLessThan(yEvenements);
  await carte.getByRole("button", { name: `M'inscrire à « ${titre} »` }).click();
  await expect(carte.getByTestId("inscrit")).toHaveText("Vous êtes inscrit");
  await capturer(pm, "15-accueil-evenements");

  // L'admin voit l'inscrit.
  await ligne.click();
  await expect(page.getByTestId("nombre-inscrits")).toHaveText("(1 inscrit)");
  await expect(page.getByTestId("inscrit")).toContainText("Membre Démo A");

  // Désinscription, puis réinscription.
  await carte.getByRole("button", { name: `Me désinscrire de « ${titre} »` }).click();
  await expect(carte.getByRole("button", { name: `M'inscrire à « ${titre} »` })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("nombre-inscrits")).toHaveText("(Aucun inscrit)");
  await carte.getByRole("button", { name: `M'inscrire à « ${titre} »` }).click();
  await expect(carte.getByTestId("inscrit")).toBeVisible();

  // Fermeture des inscriptions : l'inscrit reste, plus de bouton « Je m'inscris » pour les autres.
  await page.reload();
  await page.getByTestId("case-inscriptions").uncheck();
  await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(page.getByTestId("evenement-resultat")).toBeVisible();
  await expect(page.getByTestId("nombre-inscrits")).toHaveText("(1 inscrit)");
  await page.goto(A);
  const carteAdmin = page.getByTestId("evenement").filter({ hasText: titre });
  await expect(carteAdmin).toBeVisible();
  await expect(carteAdmin.getByRole("button", { name: /M'inscrire/ })).toHaveCount(0);

  // Un autre CSE ne voit pas l'événement.
  const autre = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const pb = await autre.newPage();
  await depuisIp(pb, "10.15.0.3");
  await seConnecter(pb, B, "admin@demo-b.test");
  await expect(pb.getByRole("heading", { name: "Vos applications" })).toBeVisible();
  await expect(pb.getByText(titre)).toHaveCount(0);
  await pb.goto(`${B}/admin/evenements`);
  await expect(pb.getByText(titre)).toHaveCount(0);
  await autre.close();

  // Suppression : l'événement disparaît de l'accueil.
  await page.goto(`${A}/admin/evenements`);
  await page.getByTestId("evenement-admin").filter({ hasText: titre }).click();
  await page.getByRole("button", { name: "Supprimer l'événement" }).click();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await page.waitForURL(`${A}/admin/evenements`);
  await expect(page.getByTestId("evenement-admin").filter({ hasText: titre })).toHaveCount(0);
  await pm.reload();
  await expect(pm.getByRole("heading", { name: "Vos applications" })).toBeVisible();
  await expect(pm.getByText(titre)).toHaveCount(0);
  await membre.close();
});

test("événements : réservés aux admins côté administration", async ({ page }) => {
  await depuisIp(page, "10.15.0.4");
  await seConnecter(page, A, "membre@demo-a.test");
  await page.goto(`${A}/admin/evenements`);
  await expect(page.getByRole("heading", { name: "Événements" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
});
