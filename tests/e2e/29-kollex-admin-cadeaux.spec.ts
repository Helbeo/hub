// KOLLEX (K5b) : cadeaux, tickets d'or, badges, journal du jeu et « Signaler », sous /kollex/admin.
// Seed local : jeu lancé sur demo-a, 15 cartes du CSE, Kollex inactif sur demo-b. Les cadeaux vont à
// l'admin lui-même (il joue aussi, décision du 13/12/2026) pour ne pas changer l'état des autres
// tests. Les règles (rôle, CSE, stock, dates, conditions) sont testées en base (pgTAP, K2d).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const B = `http://demo-b.${ROOT_DOMAIN}`;
const ADMIN = "Admin Démo A";

// Image PNG de 1 × 1 pixel (lot du ticket d'or).
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
  "base64",
);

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

test("admin de demo-a : cadeaux, ticket d'or, badge, journal, signaler", async ({ page }) => {
  test.setTimeout(180_000);
  const problemes: string[] = [];
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.29.0.1" });
  await seConnecter(page, A, "admin@demo-a.test");

  // Cadeaux : un paquet bonus, puis une carte.
  await page.goto(`${A}/kollex/admin`);
  await page.getByRole("link", { name: "Cadeaux", exact: true }).first().click();
  await expect(page).toHaveURL(`${A}/kollex/admin/cadeaux`);
  await page.getByTestId("gift-pack-target").selectOption({ label: ADMIN });
  await page.getByTestId("gift-pack-send").click();
  await page.getByTestId("gift-pack-confirm").click();
  await expect(page.getByTestId("gift-pack").getByRole("status")).toBeVisible();
  await expect(page.getByTestId("pack-batch").first()).toContainText(ADMIN);

  await page.getByTestId("gift-card-player").selectOption({ label: ADMIN });
  await page.getByTestId("gift-card-choice").first().click();
  await page.getByTestId("gift-card-confirm").click();
  await expect(page.getByTestId("gift-card-message")).toBeVisible();
  await expect(page.getByTestId("card-gift").first()).toContainText(ADMIN);
  problemes.push(...(await contraste(page)));
  await capturer(page, "47-kollex-admin-cadeaux");

  // Ticket d'or : création avec image (bucket privé), puis détail.
  await page.goto(`${A}/kollex/admin/tickets-or`);
  await page.getByTestId("gold-new").click();
  await page.locator('input[name="gold-name"]').fill("Bon d'achat e2e");
  await page.locator('textarea[name="gold-description"]').fill("Lot de test.");
  await page.locator('input[name="gold-image"]').setInputFiles({ name: "lot.png", mimeType: "image/png", buffer: PNG });
  await page.locator('input[name="gold-stock"]').fill("2");
  await page.getByTestId("gold-submit").click();
  await expect(page.getByTestId("gold-message")).toBeVisible();
  const lot = page.getByTestId("gold-item").filter({ hasText: "Bon d'achat e2e" });
  await expect(lot).toBeVisible();
  await expect(lot.locator("img")).toHaveAttribute("src", /kollex-tickets-or/);
  problemes.push(...(await contraste(page)));
  await lot.click();
  await expect(page.getByRole("heading", { name: "Bon d'achat e2e" })).toBeVisible();
  await expect(page).toHaveURL(/\/kollex\/admin\/tickets-or\/[0-9a-f-]{36}$/);
  // Les pages quittées restent en mémoire, cachées (Next 16) : on vise la partie visible.
  await expect(page.getByTestId("gold-counts").filter({ visible: true })).toContainText("2 restants");

  // Badges : création d'un badge manuel, attribution à l'admin.
  await page.goto(`${A}/kollex/admin/badges`);
  await page.getByTestId("badge-new").click();
  await page.locator('input[name="badge-name"]').fill("Badge e2e");
  await page.locator('input[name="badge-description"]').fill("Attribué par le test.");
  await page.getByTestId("badge-submit").click();
  await expect(page.getByTestId("badge-message")).toBeVisible();
  const badge = page.locator('[data-testid="admin-badge"][data-name="Badge e2e"]');
  await expect(badge).toBeVisible();
  await badge.getByTestId("badge-award").click();
  await badge.getByTestId("award-panel").getByLabel(ADMIN, { exact: true }).check();
  await badge.getByTestId("award-submit").click();
  await expect(page.getByTestId("badge-list-message")).toBeVisible();
  problemes.push(...(await contraste(page)));

  // Journal du jeu : les actions ci-dessus, seulement celles du jeu.
  await page.goto(`${A}/kollex/admin/journal`);
  for (const a of ["kollex_grant_pack", "kollex_give_card", "kollex_create_gold_ticket", "kollex_create_org_badge", "kollex_award_badge"]) {
    await expect(page.locator(`[data-testid="journal-entry"][data-action="${a}"]`).first()).toBeVisible();
  }
  await expect(page.locator('[data-testid="journal-entry"]:not([data-action^="kollex_"])')).toHaveCount(0);
  await page.getByLabel("Type d'action").selectOption("kollex_award_badge");
  await page.getByTestId("journal-apply").click();
  await expect(page.locator('[data-testid="journal-entry"][data-action="kollex_award_badge"]').first()).toContainText("Badge e2e");
  await expect(page.locator('[data-testid="journal-entry"]:not([data-action="kollex_award_badge"])')).toHaveCount(0);
  problemes.push(...(await contraste(page)));

  // Signaler : un message, retrouvé dans la liste.
  await page.goto(`${A}/kollex/admin/signaler`);
  await page.getByTestId("feedback-message").fill("Message de test e2e.");
  await page.getByTestId("feedback-submit").click();
  await expect(page.getByTestId("feedback-sent")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("feedback-item").first()).toContainText("Message de test e2e.");

  // Côté joueur : la carte offerte et le paquet bonus sont notifiés.
  await page.goto(`${A}/kollex/notifications`);
  await expect(page.getByText(/paquet bonus/i).first()).toBeVisible();
  await expect(page.getByText(/badge/i).first()).toBeVisible();

  expect(problemes, "contrastes insuffisants").toEqual([]);
});

test("refus : membre de demo-a, visiteur et admin de demo-b n'ouvrent pas cadeaux, lots, badges, journal", async ({ page, browser }) => {
  const chemins = ["/kollex/admin/cadeaux", "/kollex/admin/tickets-or", "/kollex/admin/badges", "/kollex/admin/journal", "/kollex/admin/signaler"];
  for (const c of chemins) {
    await page.goto(`${A}${c}`);
    await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  }
  for (const [origine, email, ip] of [[A, "membre@demo-a.test", "10.29.0.2"], [B, "admin@demo-b.test", "10.29.0.3"]] as const) {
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
