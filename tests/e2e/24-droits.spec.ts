// Rubrique « Vos droits » (migration 34) : l'admin publie une question-réponse et un
// document (accord d'entreprise en PDF) ; un membre voit la carte « Vos droits » dans la
// section « Votre CSE » de l'accueil, puis la page /droits (par thème, réponse dépliable,
// recherche sans accents, filtre par thème, lien vers le PDF) ; l'admin modifie puis
// supprime. demo-b (rubrique non activée) : ni carte, ni page. Visiteur : introuvable.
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

test("l'admin publie des fiches ; un membre les retrouve, cherche et filtre", async ({ page, browser }) => {
  const question = `Enfant malade : combien de jours ${n} ?`;
  const accord = `Accord télétravail ${n}`;
  await depuisIp(page, "10.24.0.1");
  await seConnecter(page, A, "admin@demo-a.test");

  // Question-réponse.
  await page.goto(`${A}/admin/droits`);
  await page.getByRole("link", { name: "Nouvelle fiche" }).click();
  let form = page.getByTestId("formulaire-fiche").filter({ visible: true });
  await form.getByLabel("Thème").selectOption("conges");
  await form.getByLabel("Question ou titre du document").fill(question);
  await form.getByLabel(/Réponse ou description/).fill("Trois jours par an, cinq pour un enfant de moins d'un an.");
  await form.getByRole("button", { name: "Publier la fiche" }).click();
  await page.waitForURL(`${A}/admin/droits`);
  await expect(page.getByTestId("fiche-admin").filter({ hasText: question })).toContainText("réponse");

  // Document seul : refusé sans PDF, publié avec.
  await page.getByRole("link", { name: "Nouvelle fiche" }).click();
  form = page.getByTestId("formulaire-fiche").filter({ visible: true });
  await form.getByLabel("Thème").selectOption("accords");
  await form.getByLabel("Question ou titre du document").fill(accord);
  await form.getByRole("button", { name: "Publier la fiche" }).click();
  await expect(form.getByRole("alert")).toHaveText("Écrivez la réponse ou ajoutez un document PDF.");
  await form.getByLabel("Document PDF").setInputFiles({ name: "accord.pdf", mimeType: "application/pdf", buffer: PDF });
  await form.getByRole("button", { name: "Publier la fiche" }).click();
  await page.waitForURL(`${A}/admin/droits`);
  await expect(page.getByTestId("fiche-admin").filter({ hasText: accord })).toContainText("document PDF");

  // Un membre : carte dans « Votre CSE », puis la page.
  const membre = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const pm = await membre.newPage();
  await depuisIp(pm, "10.24.0.2");
  await seConnecter(pm, A, "membre@demo-a.test");
  const section = pm.getByTestId("section-votre-cse");
  await expect(section.getByRole("link", { name: "Vos droits" })).toBeVisible();
  await expect(pm.getByTestId("nom-module").filter({ hasText: "Vos droits" })).toHaveCount(0);
  await section.getByRole("link", { name: "Vos droits" }).click();
  await pm.waitForURL(`${A}/droits`);
  await expect(pm.getByRole("heading", { name: "Vos droits", level: 1 })).toBeVisible();
  await expect(pm.getByRole("heading", { name: "Congés et absences", level: 2 })).toBeVisible();
  await expect(pm.getByRole("heading", { name: "Accords d'entreprise", level: 2 })).toBeVisible();

  // Réponse repliée, puis dépliée.
  const fiche = pm.getByTestId("fiche").filter({ visible: true }).filter({ hasText: question });
  await expect(fiche.getByTestId("reponse-fiche")).toBeHidden();
  await fiche.getByText(question).click();
  await expect(fiche.getByTestId("reponse-fiche")).toHaveText("Trois jours par an, cinq pour un enfant de moins d'un an.");
  await expect(pm.getByTestId("fiche").filter({ visible: true }).filter({ hasText: accord }).getByTestId("pdf-fiche")).toHaveAttribute("href", /droits-documents/);

  // Recherche sans accents (réponse dépliée d'office), puis filtre par thème.
  await pm.getByLabel("Rechercher").fill("teletravail");
  await pm.getByRole("button", { name: "Chercher" }).click();
  await pm.waitForURL(/q=teletravail/);
  await expect(pm.getByTestId("fiche").filter({ visible: true }).filter({ hasText: accord })).toHaveCount(1);
  await expect(pm.getByTestId("fiche").filter({ visible: true }).filter({ hasText: question })).toHaveCount(0);
  await pm.goto(`${A}/droits?q=${encodeURIComponent("moins d'un an")}`);
  await expect(pm.getByTestId("fiche").filter({ visible: true }).filter({ hasText: question }).getByTestId("reponse-fiche")).toBeVisible();
  await pm.goto(`${A}/droits?theme=accords`);
  await expect(pm.getByTestId("fiche").filter({ visible: true }).filter({ hasText: accord })).toHaveCount(1);
  await expect(pm.getByTestId("fiche").filter({ visible: true }).filter({ hasText: question })).toHaveCount(0);

  // Le membre n'a pas accès à l'administration.
  await pm.goto(`${A}/admin/droits`);
  await expect(pm.getByTestId("formulaire-fiche")).toHaveCount(0);
  await expect(pm.getByTestId("fiches-admin")).toHaveCount(0);

  // Modification de la réponse, puis suppression.
  await page.getByTestId("fiche-admin").filter({ hasText: question }).click();
  form = page.getByTestId("formulaire-fiche").filter({ visible: true });
  await form.getByLabel(/Réponse ou description/).fill("Trois jours par an (accord d'entreprise).");
  await form.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(form.getByTestId("fiche-resultat")).toBeVisible();
  await pm.goto(`${A}/droits?q=accord`);
  await expect(pm.getByTestId("fiche").filter({ visible: true }).filter({ hasText: question })).toContainText("Trois jours par an (accord d'entreprise).");

  await page.getByRole("button", { name: "Supprimer la fiche" }).click();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await page.waitForURL(`${A}/admin/droits`);
  await expect(page.getByTestId("fiche-admin").filter({ hasText: question })).toHaveCount(0);
  await pm.goto(`${A}/droits`);
  await expect(pm.getByTestId("fiche").filter({ visible: true }).filter({ hasText: question })).toHaveCount(0);
  await membre.close();
});

test("demo-b (rubrique non activée) : ni carte « Vos droits », ni page /droits", async ({ page }) => {
  await depuisIp(page, "10.24.0.3");
  await seConnecter(page, B, "membre@demo-b.test");
  await expect(page.getByRole("heading", { name: "Vos applications" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Vos droits" })).toHaveCount(0);
  await page.goto(`${B}/droits`);
  await expect(page.getByRole("heading", { name: "Vos droits" })).toHaveCount(0);
  await expect(page.getByTestId("fiche")).toHaveCount(0);
});

test("visiteur : /droits introuvable, sans contenu de la rubrique", async ({ page }) => {
  await depuisIp(page, "10.24.0.4");
  await page.goto(`${A}/droits`);
  await expect(page.getByRole("heading", { name: "Vos droits" })).toHaveCount(0);
  await expect(page.getByTestId("fiche")).toHaveCount(0);
});
