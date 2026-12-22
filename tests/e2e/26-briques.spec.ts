// Briques d'un client (migration 43) : le super-admin ouvre ou retire un module à un client
// existant ; l'admin du client affiche ou masque les siennes, sans pouvoir en ouvrir.
// Remet demo-a dans l'état du seed à la fin. Chaque personne simule sa propre IP.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const PLATEFORME = `http://admin.${ROOT_DOMAIN}`;

async function seConnecter(page: Page, origine: string, email: string) {
  await demanderConnexion(page, origine, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

async function personne(browser: Browser, ip: string, origine: string, email: string): Promise<Page> {
  const contexte = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const page = await contexte.newPage();
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await seConnecter(page, origine, email);
  return page;
}

const brique = (page: Page, code: string) => page.locator(`[data-testid="brique"][data-code="${code}"]`);

test("super-admin ouvre une brique, l'admin du client la masque et la réaffiche, le super-admin la retire", async ({ browser }) => {
  test.setTimeout(150_000);
  const sup = await personne(browser, "10.25.0.1", PLATEFORME, "super@hub.test");
  const admin = await personne(browser, "10.25.0.2", A, "admin@demo-a.test");
  const membre = await personne(browser, "10.25.0.3", A, "membre@demo-a.test");
  const noms = membre.getByTestId("nom-module");

  // Jargo n'est pas ouvert à demo-a : l'admin ne le voit pas dans ses briques.
  await admin.goto(`${A}/admin/briques`);
  await expect(brique(admin, "sondages").getByTestId("etat-brique")).toHaveText("Affichée");
  await expect(brique(admin, "jargo")).toHaveCount(0);

  // Le super-admin l'ouvre depuis la liste des clients.
  const carte = sup.locator('[data-testid="client"][data-sous-domaine="demo-a"]');
  await carte.getByRole("button", { name: "CSE Démo A" }).click();
  const enregistrer = carte.getByRole("button", { name: "Enregistrer les modules" });
  await expect(enregistrer).toHaveCount(0); // rien de changé : pas de bouton
  // Kollex déjà ouvert à demo-a : aucune création proposée.
  await expect(carte.getByTestId("creation-kollex")).toHaveCount(0);
  await carte.getByRole("switch", { name: "Jargo" }).check();
  await enregistrer.click();
  await expect(carte.getByRole("status")).toHaveText("Modules enregistrés.");
  await expect(enregistrer).toHaveCount(0);
  await expect(carte.getByRole("switch", { name: "Jargo" })).toBeChecked();
  await capturer(sup, "26-console-modules");

  await membre.goto(A);
  await expect(noms.filter({ hasText: "Jargo" })).toHaveCount(1);

  // L'admin masque Jargo : plus de tuile ni de page pour le salarié, les autres restent.
  await admin.reload();
  await admin.getByRole("button", { name: "Masquer Jargo" }).click();
  await expect(brique(admin, "jargo").getByTestId("etat-brique")).toHaveText("Masquée");
  await capturer(admin, "26-admin-briques");
  await membre.reload();
  await expect(noms.filter({ hasText: "Sondages" })).toHaveCount(1);
  await expect(noms.filter({ hasText: "Jargo" })).toHaveCount(0);
  await membre.goto(`${A}/jargo`);
  await expect(membre.getByRole("heading", { name: "Page introuvable" })).toBeVisible();

  // Il la réaffiche.
  await admin.getByRole("button", { name: "Afficher Jargo" }).click();
  await expect(brique(admin, "jargo").getByTestId("etat-brique")).toHaveText("Affichée");
  await membre.goto(A);
  await expect(noms.filter({ hasText: "Jargo" })).toHaveCount(1);

  // Un simple membre n'a pas la page.
  await membre.goto(`${A}/admin/briques`);
  await expect(membre.getByRole("heading", { name: "Page introuvable" })).toBeVisible();

  // Le super-admin la retire : elle quitte la page de l'admin.
  await carte.getByRole("switch", { name: "Jargo" }).uncheck();
  await enregistrer.click();
  await expect(carte.getByRole("status")).toHaveText("Modules enregistrés.");
  await expect(carte.getByRole("switch", { name: "Jargo" })).not.toBeChecked();
  await admin.reload();
  await expect(brique(admin, "sondages")).toBeVisible();
  await expect(brique(admin, "jargo")).toHaveCount(0);

  for (const p of [sup, admin, membre]) await p.context().close();
});
