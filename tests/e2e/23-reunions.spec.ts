// Rubrique « Comptes rendus » (migration 33) : l'admin publie un compte rendu avec son PDF
// et un autre avec un résumé seul ; un membre voit la carte « Comptes rendus » dans la
// section « Votre CSE » de l'accueil, puis la bibliothèque /reunions (par année, recherche
// sans accents, filtre par type, lien vers le PDF) ; l'admin modifie puis supprime.
// demo-b (rubrique non activée) : ni carte, ni page. Visiteur : introuvable.
// Chaque test simule sa propre IP (limite de 20 essais par heure).
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const B = `http://demo-b.${ROOT_DOMAIN}`;
const n = Date.now();

/** Petit PDF (contrôlé par son en-tête « %PDF- »). */
const PDF = Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n");

const depuisIp = (page: Page, ip: string) => page.setExtraHTTPHeaders({ "x-forwarded-for": ip });

async function seConnecter(page: Page, origine: string, email: string) {
  await demanderConnexion(page, origine, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

test("l'admin publie des comptes rendus ; un membre les retrouve, cherche et filtre", async ({ page, browser }) => {
  const avecPdf = `Réunion de janvier ${n}`;
  const resumeSeul = `CSSCT du printemps ${n}`;
  await depuisIp(page, "10.23.0.1");
  await seConnecter(page, A, "admin@demo-a.test");

  // Compte rendu avec PDF.
  await page.goto(`${A}/admin/reunions`);
  await page.getByRole("link", { name: "Nouveau compte rendu" }).click();
  let form = page.getByTestId("formulaire-compte-rendu").filter({ visible: true });
  await form.getByLabel("Titre").fill(avecPdf);
  await form.getByLabel("Date de la réunion").fill("2026-01-15");
  await form.getByLabel("Type de réunion").selectOption("ordinaire");
  await form.getByLabel("PDF du compte rendu").setInputFiles({ name: "pv.pdf", mimeType: "application/pdf", buffer: PDF });
  await form.getByRole("button", { name: "Publier le compte rendu" }).click();
  await page.waitForURL(`${A}/admin/reunions`);
  await expect(page.getByTestId("compte-rendu-admin").filter({ hasText: avecPdf })).toContainText("Réunion ordinaire · PDF");

  // Sans PDF ni résumé : refusé ; avec un résumé : publié.
  await page.getByRole("link", { name: "Nouveau compte rendu" }).click();
  form = page.getByTestId("formulaire-compte-rendu").filter({ visible: true });
  await form.getByLabel("Titre").fill(resumeSeul);
  await form.getByLabel("Date de la réunion").fill("2025-04-02");
  await form.getByLabel("Type de réunion").selectOption("cssct");
  await form.getByRole("button", { name: "Publier le compte rendu" }).click();
  await expect(form.getByRole("alert")).toHaveText("Ajoutez le PDF du compte rendu ou un résumé.");
  await form.getByLabel(/Résumé ou ordre du jour/).fill("Télétravail et sécurité des entrepôts.");
  await form.getByRole("button", { name: "Publier le compte rendu" }).click();
  await page.waitForURL(`${A}/admin/reunions`);
  await expect(page.getByTestId("compte-rendu-admin").filter({ hasText: resumeSeul })).toContainText("CSSCT · résumé");

  // Un membre : carte dans « Votre CSE », puis la bibliothèque.
  const membre = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const pm = await membre.newPage();
  await depuisIp(pm, "10.23.0.2");
  await seConnecter(pm, A, "membre@demo-a.test");
  const section = pm.getByTestId("section-votre-cse");
  await expect(section.getByRole("link", { name: "Comptes rendus" })).toBeVisible();
  await expect(pm.getByTestId("nom-module").filter({ hasText: "Comptes rendus" })).toHaveCount(0);
  await section.getByRole("link", { name: "Comptes rendus" }).click();
  await pm.waitForURL(`${A}/reunions`);
  await expect(pm.getByRole("heading", { name: "Comptes rendus", level: 1 })).toBeVisible();
  await expect(pm.getByRole("heading", { name: "2026", level: 2 })).toBeVisible();
  const carte = pm.getByTestId("compte-rendu").filter({ hasText: avecPdf });
  await expect(carte.getByTestId("type-compte-rendu")).toHaveText("Réunion ordinaire");
  await expect(carte.getByTestId("pdf-compte-rendu")).toHaveAttribute("href", /reunions-documents/);
  await expect(pm.getByTestId("compte-rendu").filter({ hasText: resumeSeul })).toContainText("Télétravail et sécurité des entrepôts.");

  // Recherche sans accents, puis filtre par type.
  await pm.getByLabel("Rechercher").fill(`teletravail`);
  await pm.getByRole("button", { name: "Chercher" }).click();
  await pm.waitForURL(/q=teletravail/);
  await expect(pm.getByTestId("compte-rendu").filter({ visible: true }).filter({ hasText: resumeSeul })).toHaveCount(1);
  await expect(pm.getByTestId("compte-rendu").filter({ visible: true }).filter({ hasText: avecPdf })).toHaveCount(0);
  await pm.goto(`${A}/reunions?type=ordinaire`);
  await expect(pm.getByTestId("compte-rendu").filter({ visible: true }).filter({ hasText: avecPdf })).toHaveCount(1);
  await expect(pm.getByTestId("compte-rendu").filter({ visible: true }).filter({ hasText: resumeSeul })).toHaveCount(0);

  // Le membre n'a pas accès à l'administration.
  await pm.goto(`${A}/admin/reunions`);
  await expect(pm.getByTestId("formulaire-compte-rendu")).toHaveCount(0);
  await expect(pm.getByTestId("comptes-rendus-admin")).toHaveCount(0);

  // Modification (retrait du PDF : le résumé devient obligatoire), puis suppression.
  await page.getByTestId("compte-rendu-admin").filter({ hasText: avecPdf }).click();
  form = page.getByTestId("formulaire-compte-rendu").filter({ visible: true });
  await form.getByLabel("Retirer le PDF").check();
  await form.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(form.getByRole("alert")).toHaveText("Ajoutez le PDF du compte rendu ou un résumé.");
  await form.getByLabel(/Résumé ou ordre du jour/).fill("Budget des activités sociales voté.");
  await form.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(form.getByTestId("compte-rendu-resultat")).toBeVisible();
  await pm.goto(`${A}/reunions`);
  const modifiee = pm.getByTestId("compte-rendu").filter({ visible: true }).filter({ hasText: avecPdf });
  await expect(modifiee).toContainText("Budget des activités sociales voté.");
  await expect(modifiee.getByTestId("pdf-compte-rendu")).toHaveCount(0);

  await page.getByRole("button", { name: "Supprimer le compte rendu" }).click();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await page.waitForURL(`${A}/admin/reunions`);
  await expect(page.getByTestId("compte-rendu-admin").filter({ hasText: avecPdf })).toHaveCount(0);
  await pm.goto(`${A}/reunions`);
  await expect(pm.getByTestId("compte-rendu").filter({ visible: true }).filter({ hasText: avecPdf })).toHaveCount(0);
  await membre.close();
});

test("demo-b (rubrique non activée) : ni carte « Comptes rendus », ni page /reunions", async ({ page }) => {
  await depuisIp(page, "10.23.0.3");
  await seConnecter(page, B, "membre@demo-b.test");
  await expect(page.getByRole("heading", { name: "Vos applications" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Comptes rendus" })).toHaveCount(0);
  await page.goto(`${B}/reunions`);
  await expect(page.getByRole("heading", { name: "Comptes rendus" })).toHaveCount(0);
  await expect(page.getByTestId("compte-rendu")).toHaveCount(0);
});

test("visiteur : /reunions introuvable, sans contenu de la rubrique", async ({ page }) => {
  await depuisIp(page, "10.23.0.4");
  await page.goto(`${A}/reunions`);
  await expect(page.getByRole("heading", { name: "Comptes rendus" })).toHaveCount(0);
  await expect(page.getByTestId("compte-rendu")).toHaveCount(0);
});
