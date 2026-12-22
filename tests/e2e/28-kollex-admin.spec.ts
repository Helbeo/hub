// KOLLEX (K5a) : gestion du jeu par l'admin du CSE, sous /kollex/admin. Seed local : jeu lancé
// sur demo-a (supabase/seed.sql), Kollex inactif sur demo-b. Les règles (minimum par rareté,
// lancement définitif, annulation des offres) sont testées en base (pgTAP, K2d).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const B = `http://demo-b.${ROOT_DOMAIN}`;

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

test("admin de demo-a : tableau de bord, lancement, catalogue, réglages des échanges", async ({ page }) => {
  test.setTimeout(120_000);
  const problemes: string[] = [];
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.28.0.1" });
  await seConnecter(page, A, "admin@demo-a.test");

  // Lien depuis l'administration du HUB.
  await page.goto(`${A}/admin/invitations`);
  await page.getByRole("link", { name: "Kollex", exact: true }).first().click();
  await expect(page).toHaveURL(`${A}/kollex/admin`);
  await expect(page.getByTestId("launch-state")).toContainText("Jeu lancé le");
  await expect(page.getByTestId("link-launch")).toHaveCount(0);
  problemes.push(...(await contraste(page)));
  await capturer(page, "46-kollex-admin");

  // Lancement : déjà fait (seed).
  await page.goto(`${A}/kollex/admin/lancement`);
  await expect(page.getByTestId("launched")).toBeVisible();

  // Catalogue : minimum par rareté affiché (le seed n'a pas de carte du catalogue commun).
  await page.goto(`${A}/kollex/admin/catalogue`);
  await expect(page.getByTestId("quotas")).toBeVisible();
  await expect(page.getByTestId("launched-banner")).toBeVisible();
  problemes.push(...(await contraste(page)));

  // Réglages : fermer puis rouvrir les échanges.
  await page.goto(`${A}/kollex/admin/reglages`);
  await expect(page.getByTestId("trades-state")).toHaveText("Activés");
  await page.getByTestId("trades-disable").click();
  await page.getByTestId("trades-confirm-yes").click();
  await expect(page.getByTestId("trades-state")).toHaveText("Désactivés");
  await page.goto(`${A}/kollex/echanges`);
  await expect(page.getByRole("heading", { name: "Échanges" })).toBeVisible();
  await expect(page.getByTestId("trades-tab")).toHaveCount(0);
  await page.goto(`${A}/kollex/admin/reglages`);
  await page.getByTestId("trades-enable").click();
  await expect(page.getByTestId("trades-state")).toHaveText("Activés");
  problemes.push(...(await contraste(page)));

  expect(problemes, "contrastes insuffisants").toEqual([]);
});

test("refus : membre de demo-a, visiteur et admin de demo-b n'ouvrent pas la gestion du jeu", async ({ page, browser }) => {
  const chemins = ["/kollex/admin", "/kollex/admin/lancement", "/kollex/admin/catalogue", "/kollex/admin/reglages"];
  for (const c of chemins) {
    await page.goto(`${A}${c}`);
    await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  }
  for (const [origine, email, ip] of [[A, "membre@demo-a.test", "10.28.0.2"], [B, "admin@demo-b.test", "10.28.0.3"]] as const) {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    await p.setExtraHTTPHeaders({ "x-forwarded-for": ip });
    await seConnecter(p, origine, email);
    for (const c of chemins) {
      await p.goto(`${origine}${c}`);
      await expect(p.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
    }
    await ctx.close();
  }
});
