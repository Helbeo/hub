// KOLLEX (K4b) : collection, joueurs du CSE, fiche d'un collègue, classements, profil,
// notifications, sous /kollex. Seed local : jeu lancé sur demo-a (supabase/seed.sql), Kollex
// inactif sur demo-b. Indépendant de 25-kollex-accueil (que le paquet soit ouvert ou non).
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

test("membre de demo-a : collection, joueurs, fiche d'un collègue, classements, profil, notifications", async ({ page }) => {
  test.setTimeout(120_000);
  const problemes: string[] = [];
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.26.0.1" });
  await seConnecter(page, A, "membre@demo-a.test");

  // Collection : classeur des 15 cartes du CSE, cloche des notifications dans l'en-tête.
  await page.goto(`${A}/kollex/collection`);
  await fermerBadges(page);
  await expect(page.getByRole("heading", { name: "Ma collection" })).toBeVisible();
  await expect(page.getByTestId("collection")).toBeVisible();
  await expect(page.getByTestId("collection-progress")).toContainText("15");
  await expect(page.getByTestId("notification-bell")).toBeVisible();
  problemes.push(...(await contraste(page)));
  await capturer(page, "42-kollex-collection");

  // Joueurs du CSE, puis fiche de l'admin (qui joue aussi).
  await page.getByTestId("link-players").click();
  await expect(page).toHaveURL(`${A}/kollex/joueurs`);
  await expect(page.getByTestId("player-row").filter({ hasText: "Membre Démo A" })).toBeVisible();
  await page.getByRole("link", { name: /^Admin Démo A/ }).click();
  await expect(page.getByTestId("player-profile")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin Démo A");
  problemes.push(...(await contraste(page)));

  // Classements : « Ce mois-ci » par défaut, puis « Général ».
  await page.goto(`${A}/kollex/classement`);
  await expect(page.getByTestId("board-tab-mois")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("leaderboard")).toContainText("Membre Démo A");
  problemes.push(...(await contraste(page)));
  await capturer(page, "43-kollex-classement");
  await page.getByTestId("board-tab-general").click();
  await expect(page).toHaveURL(`${A}/kollex/classement?vue=general`);
  await expect(page.getByTestId("board-tab-general")).toHaveAttribute("aria-current", "page");

  // Mon profil : nom du HUB, chiffres, badges (dont « à découvrir »).
  await page.goto(`${A}/kollex/profil`);
  await expect(page.getByTestId("profile-name")).toHaveText("Membre Démo A");
  await expect(page.getByTestId("secrets-left")).toBeVisible();
  problemes.push(...(await contraste(page)));
  await capturer(page, "44-kollex-profil");

  // Notifications : liste ou état vide, sans erreur.
  await page.getByTestId("notification-bell").click();
  await expect(page).toHaveURL(`${A}/kollex/notifications`);
  await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
  await expect(page.getByTestId("notifications-list").or(page.getByTestId("notifications-empty"))).toBeVisible();

  // Identifiant de joueur invalide : introuvable.
  await page.goto(`${A}/kollex/joueurs/pas-un-uuid`);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();

  expect(problemes, "contrastes insuffisants").toEqual([]);
});

test("refus : visiteur et membre de demo-b n'ouvrent aucun écran de K4b", async ({ page, browser }) => {
  const chemins = ["/kollex/collection", "/kollex/joueurs", "/kollex/classement", "/kollex/profil", "/kollex/notifications"];
  for (const c of chemins) {
    await page.goto(`${A}${c}`);
    await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  }
  const ctx = await browser.newContext();
  const b = await ctx.newPage();
  await b.setExtraHTTPHeaders({ "x-forwarded-for": "10.26.0.2" });
  await seConnecter(b, B, "membre@demo-b.test");
  for (const c of chemins) {
    await b.goto(`${B}${c}`);
    await expect(b.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  }
  await ctx.close();
});
