// PRONOS n'a aucun écran hors de l'espace du client (décision de Lucas, 22/12/2026) : ni l'ancien
// écran Éditeur sur un CSE, ni dans la console admin.<domaine>. Les scores se saisissent dans
// /pronos/admin/scores (11-pronos-admin.spec.ts).
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const PLATEFORME = `http://admin.${ROOT_DOMAIN}`;

async function seConnecter(page: Page, origine: string, email: string) {
  await demanderConnexion(page, origine, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

test("refus : membre et admin du CSE n'ont ni lien ni écran Éditeur", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.12.0.1" });
  for (const email of ["membre@demo-a.test", "admin@demo-a.test"]) {
    await page.context().clearCookies();
    await seConnecter(page, A, email);
    await page.goto(`${A}/pronos`);
    await expect(page.getByRole("heading", { name: "PRONOS", exact: true })).toBeVisible();
    await expect(page.getByTestId("lien-editeur")).toHaveCount(0);
    await page.goto(`${A}/pronos/editeur`);
    await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  }
});

test("super-admin : aucun écran PRONOS dans la console", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.12.0.2" });
  await seConnecter(page, PLATEFORME, "super@hub.test");
  await expect(page.getByRole("link", { name: "Nouveau client" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /PRONOS/ })).toHaveCount(0);
  await page.goto(`${PLATEFORME}/pronos`);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
});
