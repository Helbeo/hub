// KOLLEX (K4c) : échanges, pioche miracle, mes lots, sous /kollex. Seed local (supabase/seed.sql) :
// l'admin de demo-a a « La Machine à Café » (CSE-001), le membre « Le Badge Oublié » (CSE-002),
// deux Communes : un échange est toujours possible. Les règles fines (limites, verrouillage,
// expiration) sont testées en base (pgTAP, K2).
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

async function fermerBadges(page: Page) {
  const ok = page.getByTestId("badge-popup-ok");
  await ok.waitFor({ state: "visible", timeout: 3_000 }).catch(() => {});
  for (let i = 0; i < 10 && (await ok.isVisible().catch(() => false)); i++) {
    await ok.click();
    await page.waitForTimeout(400);
  }
  await expect(page.getByTestId("badge-popup")).toHaveCount(0);
}

test("échange entre deux joueurs de demo-a : proposer, recevoir, accepter", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const problemes: string[] = [];
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.27.0.1" });
  await seConnecter(page, A, "membre@demo-a.test");

  // Le membre ouvre la fiche de l'admin et propose un échange sur « La Machine à Café ».
  await page.goto(`${A}/kollex/joueurs`);
  await fermerBadges(page);
  await page.getByRole("link", { name: /^Admin Démo A/ }).click();
  await expect(page.getByTestId("player-profile")).toBeVisible();
  await page.getByRole("button", { name: "La Machine à Café (CSE-001)" }).click();
  await page.getByTestId("propose-trade").click();
  await expect(page.getByTestId("trade-composer")).toBeVisible();
  problemes.push(...(await contraste(page)));
  await page.getByRole("button", { name: "Le Badge Oublié (CSE-002)" }).click();
  await expect(page.getByTestId("trade-recap")).toBeVisible();
  await page.getByTestId("trade-send").click();
  await expect(page).toHaveURL(`${A}/kollex/echanges?envoyee=1`);
  await expect(page.getByTestId("trade-message")).toBeVisible();
  await expect(page.getByTestId("trade-cancel")).toHaveCount(1);
  problemes.push(...(await contraste(page)));
  await capturer(page, "45-kollex-echanges");

  // L'admin la reçoit et l'accepte.
  const ctx = await browser.newContext();
  const admin = await ctx.newPage();
  await admin.emulateMedia({ reducedMotion: "reduce" });
  await admin.setExtraHTTPHeaders({ "x-forwarded-for": "10.27.0.2" });
  await seConnecter(admin, A, "admin@demo-a.test");
  await admin.goto(`${A}/kollex/echanges`);
  await fermerBadges(admin);
  await expect(admin.getByTestId("tab-recues")).toBeVisible();
  await admin.getByTestId("trade-accept").click();
  await admin.getByTestId("confirm-yes").click();
  // Attendre la réponse de la base : « Accepter » disparaît dès l'ouverture de la confirmation, et
  // fermer la fenêtre avant la réponse abandonnait l'échange (échec intermittent dans la CI).
  await expect(admin.getByTestId("trade-message")).toBeVisible();
  await expect(admin.getByTestId("trade-error")).toHaveCount(0);
  await expect(admin.getByTestId("trade-accept")).toHaveCount(0);
  await ctx.close();

  // Le membre a maintenant « La Machine à Café ».
  await page.goto(`${A}/kollex/collection`);
  await expect(page.getByRole("button", { name: "La Machine à Café (CSE-001)" })).toBeVisible();

  expect(problemes, "contrastes insuffisants").toEqual([]);
});

test("pioche miracle et mes lots s'ouvrent pour un membre de demo-a", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.27.0.3" });
  await seConnecter(page, A, "membre@demo-a.test");
  await page.goto(`${A}/kollex/pioche`);
  await fermerBadges(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("miracle-offers").or(page.getByTestId("miracle-empty")).or(page.getByTestId("miracle-done"))).toBeVisible();
  expect(await contraste(page), "contrastes insuffisants").toEqual([]);

  await page.goto(`${A}/kollex/profil`);
  await page.getByTestId("link-my-lots").click();
  await expect(page).toHaveURL(`${A}/kollex/profil/lots`);
  await expect(page.getByTestId("no-lots").or(page.getByTestId("my-lot").first())).toBeVisible();
});

test("refus : visiteur et membre de demo-b n'ouvrent ni échanges, ni pioche, ni lots", async ({ page, browser }) => {
  const chemins = ["/kollex/echanges", "/kollex/pioche", "/kollex/profil/lots"];
  for (const c of chemins) {
    await page.goto(`${A}${c}`);
    await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  }
  const ctx = await browser.newContext();
  const b = await ctx.newPage();
  await b.setExtraHTTPHeaders({ "x-forwarded-for": "10.27.0.4" });
  await seConnecter(b, B, "membre@demo-b.test");
  for (const c of chemins) {
    await b.goto(`${B}${c}`);
    await expect(b.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  }
  await ctx.close();
});
