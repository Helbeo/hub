// Boîte à idées (migration 27) : un membre propose une idée, un collègue la soutient puis
// retire son soutien, l'admin répond et change le statut, l'auteur ne peut plus la retirer,
// l'admin la retire. demo-b (module non activé) : « introuvable ». Seed local : module
// actif sur demo-a seulement. Chaque test simule sa propre IP (limite de 20 essais par heure).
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

test("proposer, soutenir, répondre, retirer une idée", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const titre = `Atelier cuisine le midi ${n}`;

  // Le membre ouvre la Boîte à idées depuis sa tuile et propose une idée.
  await depuisIp(page, "10.18.0.1");
  await seConnecter(page, A, "membre@demo-a.test");
  await page.getByRole("link", { name: "Boîte à idées" }).click();
  await expect(page).toHaveURL(`${A}/idees`);
  await expect(page.getByRole("heading", { name: "Boîte à idées", level: 1 })).toBeVisible();
  await page.getByLabel("Votre idée").fill(`  ${titre}  `);
  await page.getByLabel("Détails (facultatif)").fill("Un chef vient une fois par mois.");
  await page.getByRole("button", { name: "Proposer mon idée" }).click();
  await expect(page.getByText("Merci ! Votre idée est publiée")).toBeVisible();
  const maCarte = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: titre }) });
  await expect(maCarte).toContainText("Votre idée");
  await expect(maCarte).toContainText("Membre Démo A");
  await expect(maCarte.getByTestId("statut-idee")).toHaveText("Nouvelle");
  // Pas de soutien à sa propre idée : le total seul, sans bouton.
  await expect(maCarte.getByRole("button", { name: /Je soutiens/ })).toHaveCount(0);

  // L'admin (un collègue) la voit, avec le nom de l'auteur, et la soutient.
  const admin = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const pa = await admin.newPage();
  await depuisIp(pa, "10.18.0.2");
  await seConnecter(pa, A, "admin@demo-a.test");
  await pa.goto(`${A}/idees`);
  const carte = pa.getByRole("listitem").filter({ has: pa.getByRole("heading", { name: titre }) });
  await expect(carte).toContainText("Membre Démo A");
  await carte.getByRole("button", { name: `Je soutiens « ${titre} » (Aucun soutien)` }).click();
  await expect(carte.getByRole("button", { name: `Retirer mon soutien à « ${titre} » (1 soutien)` })).toHaveAttribute("aria-pressed", "true");
  await capturer(pa, "18-idees");

  // Retrait du soutien, puis à nouveau.
  await carte.getByRole("button", { name: /Retirer mon soutien/ }).click();
  await expect(carte.getByRole("button", { name: `Je soutiens « ${titre} » (Aucun soutien)` })).toBeVisible();
  await carte.getByRole("button", { name: /Je soutiens/ }).click();
  await expect(carte.getByTestId("soutiens")).toHaveText("1");

  // L'admin répond et passe l'idée « à l'étude ».
  await carte.getByText("Répondre ou changer le statut (admin)").click();
  await carte.getByLabel("Statut").selectOption("a_l_etude");
  await carte.getByLabel("Réponse du CSE (facultatif)").fill("Nous demandons des devis.");
  await carte.getByRole("button", { name: "Enregistrer" }).click();
  await expect(carte.getByTestId("statut-idee")).toHaveText("À l'étude");
  await expect(carte.getByTestId("reponse-idee")).toContainText("Nous demandons des devis.");

  // L'auteur voit la réponse et le soutien ; l'idée examinée ne se retire plus de son côté.
  await page.reload();
  await expect(maCarte.getByTestId("reponse-idee")).toContainText("Nous demandons des devis.");
  await expect(maCarte.getByTestId("soutiens")).toHaveText("1");
  await expect(maCarte.getByRole("button", { name: /Retirer l'idée/ })).toHaveCount(0);
  await capturer(page, "18-idees-auteur");

  // L'admin retire l'idée (confirmation en deux temps).
  await carte.getByRole("button", { name: `Retirer l'idée « ${titre} »` }).click();
  await carte.getByRole("button", { name: "Oui, retirer" }).click();
  await expect(pa.getByRole("heading", { name: titre })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Boîte à idées", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: titre })).toHaveCount(0);
  await admin.close();
});

test("Boîte à idées : introuvable sur un CSE qui ne l'a pas activée", async ({ page }) => {
  await depuisIp(page, "10.18.0.3");
  await seConnecter(page, B, "membre@demo-b.test");
  await expect(page.getByRole("link", { name: "Boîte à idées" })).toHaveCount(0);
  await page.goto(`${B}/idees`);
  await expect(page.getByRole("heading", { name: "Boîte à idées" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
});
