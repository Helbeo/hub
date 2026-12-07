// PRONOS sur ordinateur (P9) : les écrans salarié en 1440 × 900, pour comparer « avant » et
// « après » (artefact de la CI, dossier playwright-captures/bureau/). Lancé après 10 à 13 :
// le membre de demo-a a déjà ses pronos, l'admin est classé.
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;

test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false });

async function seConnecter(page: Page, origine: string, email: string) {
  await demanderConnexion(page, origine, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

async function capture(page: Page, nom: string) {
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `playwright-captures/bureau/${nom}.png`, fullPage: true });
}

test("PRONOS sur ordinateur : liste, concours, classement, pronos révélés, fiche", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.14.0.1" });
  await seConnecter(page, A, "admin@demo-a.test");

  await page.goto(`${A}/pronos`);
  await expect(page.getByRole("heading", { name: "PRONOS", exact: true })).toBeVisible();
  await capture(page, "40-pronos-liste");

  await page.getByTestId("concours").first().click();
  await expect(page.getByTestId("concours-page")).toBeVisible();
  const concoursUrl = page.url();
  await capture(page, "41-pronos-concours");

  await page.getByTestId("question-close").filter({ hasText: "Italie – Japon" }).getByRole("link", { name: "Voir les pronos des autres" }).click();
  await expect(page.getByRole("heading", { name: "Les pronos" })).toBeVisible();
  await capture(page, "42-pronos-reveles");

  await page.goto(`${concoursUrl}/classement`);
  await expect(page.getByRole("heading", { name: "Classement" })).toBeVisible();
  await capture(page, "43-pronos-classement");

  await page.goto(concoursUrl);
  await page.getByRole("link", { name: "Mes points" }).first().click();
  await expect(page.getByRole("heading", { name: "Mes points" })).toBeVisible();
  await capture(page, "44-pronos-fiche");
});
