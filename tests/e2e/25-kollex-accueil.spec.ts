// KOLLEX (K4a) : écrans joueur dans le HUB, sous /kollex. Seed local : jeu lancé sur demo-a,
// 15 cartes « du CSE » sans image (supabase/seed.sql). Kollex n'est pas activé sur demo-b.
// Accueil du jour, ouverture du paquet (sans son, animations réduites), récapitulatif,
// revisite sans second tirage ; l'admin joue aussi ; refus hors du module.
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

/** Ferme la file des badges gagnés (pop-up surprise), s'il y en a. */
async function fermerBadges(page: Page) {
  const ok = page.getByTestId("badge-popup-ok");
  await ok.waitFor({ state: "visible", timeout: 3_000 }).catch(() => {});
  for (let i = 0; i < 10 && (await ok.isVisible().catch(() => false)); i++) {
    await ok.click();
    await page.waitForTimeout(400);
  }
  await expect(page.getByTestId("badge-popup")).toHaveCount(0);
}

test("membre de demo-a : accueil du jour, ouverture du paquet, récapitulatif, pas de second tirage", async ({ page }) => {
  test.setTimeout(120_000);
  const problemes: string[] = [];
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.25.0.1" });
  await seConnecter(page, A, "membre@demo-a.test");

  // Accueil du jeu : cadre du HUB, nom du CSE, quête « Se connecter » faite, paquet prêt.
  await page.goto(`${A}/kollex`);
  await fermerBadges(page);
  await expect(page.getByTestId("nom-cse")).toHaveText("CSE Démo A");
  await expect(page.getByTestId("player-name")).toContainText("Membre Démo A");
  await expect(page.locator('[data-testid="quest"][data-code="login"]')).toHaveAttribute("data-done", "true");
  await expect(page.getByTestId("open-daily")).toBeVisible();
  problemes.push(...(await contraste(page)));
  await capturer(page, "40-kollex-accueil");

  // Ouverture : la base tire les 5 cartes ; l'adresse devient celle du paquet.
  await page.getByTestId("open-daily").click();
  await expect(page).toHaveURL(`${A}/kollex/paquet/ouvrir`);
  await expect(page.getByTestId("pack-opening")).toHaveAttribute("data-hydrated", "true");
  await expect(page.getByTestId("pack-opening")).toHaveAttribute("data-scene", "sombre");
  await page.getByTestId("sealed-pack").click({ force: true });
  await page.waitForURL(/\/kollex\/paquet\/[0-9a-f-]{36}$/);
  const paquet = page.url();
  await page.getByTestId("skip").click();
  await expect(page.getByTestId("pack-recap")).toBeVisible();
  await expect(page.getByTestId("recap-card")).toHaveCount(5);
  await fermerBadges(page);
  await capturer(page, "41-kollex-recapitulatif");

  // Rechargement : le même paquet, jamais un nouveau tirage.
  await page.reload();
  await expect(page.getByTestId("pack-recap")).toBeVisible();
  expect(page.url()).toBe(paquet);
  await page.goto(`${A}/kollex/paquet/ouvrir`);
  await expect(page.getByTestId("pack-recap")).toBeVisible();
  expect(page.url()).toBe(paquet);
  problemes.push(...(await contraste(page)));

  // Accueil : compte à rebours du prochain paquet, quête « Ouvrir son paquet » faite.
  await page.goto(`${A}/kollex`);
  await expect(page.getByTestId("next-pack")).toBeVisible();
  await expect(page.getByTestId("open-daily")).toHaveCount(0);
  await expect(page.locator('[data-testid="quest"][data-code="open_pack"]')).toHaveAttribute("data-done", "true");
  problemes.push(...(await contraste(page)));

  // Retour à l'accueil du HUB.
  await page.getByTestId("retour-hub").click();
  await expect(page).toHaveURL(`${A}/`);

  expect(problemes, "contrastes").toEqual([]);
});

test("l'admin du CSE joue aussi (décision du 13/12/2026)", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.25.0.2" });
  await seConnecter(page, A, "admin@demo-a.test");
  await page.goto(`${A}/kollex`);
  await fermerBadges(page);
  await expect(page.getByTestId("daily-pack")).toBeVisible();
  await expect(page.getByTestId("quests")).toBeVisible();
});

test("refus : visiteur et membre d'un CSE sans Kollex → « introuvable », sans contenu du jeu", async ({ page, browser }) => {
  const visiteur = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const v = await visiteur.newPage();
  await v.goto(`${A}/kollex`);
  await expect(v.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  await expect(v.getByTestId("daily-pack")).toHaveCount(0);
  await visiteur.close();

  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.25.0.3" });
  await seConnecter(page, B, "membre@demo-b.test");
  for (const chemin of ["/kollex", "/kollex/paquet/ouvrir"]) {
    await page.goto(`${B}${chemin}`);
    await expect(page.getByRole("heading", { name: "Page introuvable" }), chemin).toBeVisible();
    await expect(page.getByTestId("daily-pack")).toHaveCount(0);
    await expect(page.getByTestId("pack-opening")).toHaveCount(0);
  }
});
