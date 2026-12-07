// PRONOS sur ordinateur (P9) : les écrans salarié en 1440 × 900, en deux colonnes (panneau
// latéral à droite, encarts propres à l'ordinateur), avec captures pour comparer « avant » et
// « après » (artefact de la CI, dossier playwright-captures/bureau/). Sur téléphone, les
// encarts restent cachés. Lancé après 10 à 13 : l'admin de demo-a est classé.
import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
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

async function contraste(page: Page): Promise<string[]> {
  await page.waitForLoadState("networkidle");
  const res = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
  return res.violations.flatMap((v) => v.nodes.map((nd) => `${page.url()} — ${nd.target.join(" ")}`));
}

async function capture(page: Page, nom: string) {
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `playwright-captures/bureau/${nom}.png`, fullPage: true });
}

test("PRONOS sur ordinateur : liste, concours, classement, pronos révélés, fiche", async ({ page }) => {
  test.setTimeout(120_000);
  const problemes: string[] = [];
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.14.0.1" });
  await seConnecter(page, A, "admin@demo-a.test");

  await page.goto(`${A}/pronos`);
  await expect(page.getByRole("heading", { name: "PRONOS", exact: true })).toBeVisible();
  await expect(page.getByTestId("pronos-lateral")).toBeVisible();
  await expect(page.getByTestId("mon-bilan")).toContainText("Meilleur rang");
  await expect(page.getByTestId("calendrier").getByRole("link")).not.toHaveCount(0);
  problemes.push(...(await contraste(page)));
  await capture(page, "40-pronos-liste");

  await page.getByTestId("concours").first().click();
  await expect(page.getByTestId("concours-page")).toBeVisible();
  const concoursUrl = page.url();
  await expect(page.getByTestId("ma-participation")).toContainText("Rang");
  await expect(page.getByTestId("ma-participation")).toContainText("Prochaine clôture");
  problemes.push(...(await contraste(page)));
  await capture(page, "41-pronos-concours");

  await page.getByTestId("question-close").filter({ hasText: "Italie – Japon" }).getByRole("link", { name: "Voir les pronos des autres" }).click();
  await expect(page.getByRole("heading", { name: "Les pronos" })).toBeVisible();
  await expect(page.getByTestId("repartition")).toContainText("1 score exact");
  problemes.push(...(await contraste(page)));
  await capture(page, "42-pronos-reveles");

  await page.goto(`${concoursUrl}/classement`);
  await expect(page.getByRole("heading", { name: "Classement" })).toBeVisible();
  await expect(page.getByTestId("ma-position")).toContainText("1er");
  await expect(page.getByTestId("podium").getByRole("listitem").first()).toContainText("Admin Démo A (moi)");
  problemes.push(...(await contraste(page)));
  await capture(page, "43-pronos-classement");

  await page.goto(concoursUrl);
  await page.getByRole("link", { name: "Mes points" }).first().click();
  await expect(page.getByRole("heading", { name: "Mes points" })).toBeVisible();
  await expect(page.getByTestId("detail-participant")).toContainText("Meilleur coup");
  problemes.push(...(await contraste(page)));
  await capture(page, "44-pronos-fiche");

  expect(problemes).toEqual([]);
});

test.describe("sur téléphone", () => {
  const { defaultBrowserType: _type, ...iphone } = devices["iPhone 13"];
  void _type;
  test.use(iphone);

  test("les encarts propres à l'ordinateur restent cachés", async ({ page }) => {
    await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.14.1.1" });
    await seConnecter(page, A, "admin@demo-a.test");
    await page.goto(`${A}/pronos`);
    await expect(page.getByRole("heading", { name: "PRONOS", exact: true })).toBeVisible();
    await expect(page.getByTestId("mon-bilan")).toBeHidden();
    await expect(page.getByTestId("calendrier")).toBeHidden();
    await page.getByTestId("concours").first().click();
    await expect(page.getByTestId("bloc-classement")).toBeVisible();
    await expect(page.getByTestId("ma-participation")).toBeHidden();
  });
});
