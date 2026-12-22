// KOLLEX (K7, recette) : ouverture du paquet au doigt, reprise de tests/e2e/18-ouverture.spec.ts
// de Kollex. Chaque test ouvre un des 8 paquets bonus du second admin de demo-a (seed) : les
// paquets du jour des autres tests ne sont pas touchés. Une seule connexion pour tout le fichier.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const JOUEUR = "admin2@demo-a.test";

test.describe.configure({ mode: "serial" });

let page: Page;

async function seConnecter(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.setExtraHTTPHeaders({ "x-forwarded-for": "10.30.0.1" });
  await demanderConnexion(p, A, JOUEUR);
  await p.getByLabel("Code reçu par e-mail").fill((await dernierEmail(JOUEUR)).code);
  await p.getByRole("button", { name: "Me connecter" }).click();
  await p.waitForURL((u) => !u.pathname.startsWith("/connexion"));
  return p;
}

/** Ferme la file des badges gagnés (pop-up surprise), s'il y en a. */
async function fermerBadges(p: Page) {
  const ok = p.getByTestId("badge-popup-ok");
  await ok.waitFor({ state: "visible", timeout: 2_000 }).catch(() => {});
  for (let i = 0; i < 10 && (await ok.isVisible().catch(() => false)); i++) {
    await ok.click();
    await p.waitForTimeout(400);
  }
  await expect(p.getByTestId("badge-popup")).toHaveCount(0);
}

/** Ouvre l'écran du prochain paquet bonus non ouvert (lien de l'accueil du jeu). */
async function ouvrirBonus(p: Page) {
  await p.goto(`${A}/kollex`);
  await fermerBadges(p);
  const lien = p.locator('a[href^="/kollex/paquet/ouvrir?bonus="]').first();
  const href = await lien.getAttribute("href");
  expect(href, "un paquet bonus reste à ouvrir").toBeTruthy();
  await p.goto(`${A}${href}`);
  await expect(p.getByTestId("sealed-pack")).toBeVisible();
  await expect(p.getByTestId("sealed-pack")).toHaveAttribute("data-stage", "sealed");
  await expect(p.getByTestId("pack-opening")).toHaveAttribute("data-hydrated", "true");
  await p.waitForTimeout(300);
}

/** Toucher le paquet scellé (il flotte : clic forcé). */
async function toucher(p: Page) {
  await expect(p.getByTestId("pack-opening")).toHaveAttribute("data-hydrated", "true");
  await p.getByTestId("sealed-pack").click({ force: true });
}

/** Ligne ondulée dans le couloir de découpe, de x0 à x1 (fractions du paquet). */
function ondulee(x0 = 0.03, x1 = 1.02, n = 40): { x: number; y: number }[] {
  return Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / n, y: 0.108 + 0.045 * Math.sin(i / 3) }));
}

/** Déchire le paquet à la souris en suivant `chemin`. */
async function dechirer(p: Page, chemin = ondulee()) {
  const pack = p.getByTestId("sealed-pack");
  await expect(pack).toHaveAttribute("data-stage", "ready");
  await p.waitForTimeout(150); // fin de l'approche
  const box = (await pack.boundingBox())!;
  const at = (q: { x: number; y: number }) => [box.x + q.x * box.width, box.y + q.y * box.height] as const;
  await p.mouse.move(...at(chemin[0]));
  await p.mouse.down();
  for (const q of chemin.slice(1)) await p.mouse.move(...at(q), { steps: 2 });
  await p.mouse.up();
  return chemin;
}

/** Points du bord supérieur découpé (clip-path du haut), en fractions. */
async function bordDuHaut(p: Page) {
  const clip = (await p.getByTestId("pack-top").getAttribute("data-clip"))!;
  const pts = clip.replace(/^polygon\(|\)$/g, "").split(",").map((s) => s.trim().split(/\s+/).map((v) => parseFloat(v) / 100));
  return pts.slice(2).map(([x, y]) => ({ x, y })); // après « 0% 0%, 100% 0% »
}

/** Retourne les 5 cartes une à une, puis le récapitulatif ; rien ne trahit une carte avant son tour. */
async function toutReveler(p: Page) {
  const scene = p.getByTestId("pack-opening");
  for (let k = 0; k < 5; k++) {
    const carte = p.getByTestId("reveal-card");
    await expect(carte).toHaveAttribute("data-flipped", "false");
    await expect(scene.getByTestId("revealed-face")).toHaveCount(k);
    await expect(scene.locator("[data-testid=card-stack] img")).toHaveCount(await scene.locator("[data-testid=revealed-face] img").count());
    await expect(scene.locator("[data-rarity]")).toHaveCount(await scene.locator("[data-testid=revealed-face] [data-rarity]").count());
    await expect(p.getByTestId("reveal-button")).toBeEnabled();
    await carte.click();
    await expect(p.getByTestId("reveal-card")).toHaveAttribute("data-flipped", "true");
    await expect(scene.getByTestId("revealed-face")).toHaveCount(k + 1);
    await expect(p.getByTestId("reveal-button")).toBeEnabled();
    await p.getByTestId("reveal-button").click();
  }
  await expect(p.getByTestId("pack-recap")).toBeVisible();
  await expect(p.getByTestId("recap-card")).toHaveCount(5);
}

test.beforeAll(async ({ browser }) => {
  page = await seConnecter(browser);
});

test.afterAll(async () => {
  await page.context().close();
});

test("geste ondulé : le paquet s'ouvre, le bord déchiré reprend le tracé, rien ne trahit les cartes", async () => {
  await ouvrirBonus(page);
  // Booster bleu au nom de l'entreprise (CSE Démo A) ; un god pack ne devient doré qu'une fois touché.
  const booster = page.getByTestId("pack-body").locator("svg");
  await expect(booster).toHaveAttribute("data-visuel", "booster-bleu");
  await expect(booster).toContainText("DÉMO A");
  await toucher(page);
  await page.waitForURL(/\/kollex\/paquet\/[0-9a-f-]{36}$/); // le tirage a eu lieu au toucher
  const chemin = await dechirer(page);
  await expect(page.getByTestId("pack-opening")).toHaveAttribute("data-phase", /opening|cards/);
  const bord = await bordDuHaut(page);
  expect(bord.length).toBeGreaterThan(10);
  const ys = bord.map((q) => q.y);
  expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.04);
  for (const q of bord.slice(1, -1)) {
    const proche = chemin.reduce((best, c) => Math.min(best, Math.hypot(c.x - q.x, c.y - q.y)), Infinity);
    expect(proche).toBeLessThan(0.03);
  }
  await expect(page.getByTestId("card-stack").locator("svg[data-visuel^=dos-]").first()).toContainText("DÉMO A");
  await toutReveler(page);
});

test("gestes refusés : départ au milieu, sortie du couloir, arrêt à 60 % — le paquet reste fermé", async () => {
  await ouvrirBonus(page);
  await toucher(page);
  const pack = page.getByTestId("sealed-pack");
  await dechirer(page, ondulee(0.5, 1.02));
  await expect(page.getByTestId("cut-hint")).toHaveText("Commence à gauche du paquet");
  await expect(pack).toHaveAttribute("data-stage", "ready");
  await dechirer(page, [...ondulee(0.03, 0.5, 20), { x: 0.55, y: 0.45 }, { x: 0.7, y: 0.45 }]);
  await expect(page.getByTestId("cut-hint")).toHaveText("Repars du bord gauche, puis glisse sans relâcher");
  await expect(pack).toHaveAttribute("data-stage", "ready");
  await dechirer(page, ondulee(0.03, 0.6, 25));
  await expect(page.getByTestId("cut-hint")).toHaveText("Repars du bord gauche, puis glisse sans relâcher");
  await expect(pack).toHaveAttribute("data-stage", "ready");
  await expect(page.getByTestId("cut-meter")).toContainText("0 %");
  await dechirer(page); // un vrai geste ouvre ensuite le paquet
  await expect(page.getByTestId("reveal-card")).toBeVisible();
});

test("recharger pendant l'ouverture : récapitulatif du même paquet, aucun second tirage", async () => {
  await ouvrirBonus(page);
  await toucher(page);
  await page.waitForURL(/\/kollex\/paquet\/[0-9a-f-]{36}$/);
  const url = page.url();
  await dechirer(page);
  await page.reload();
  await expect(page.getByTestId("pack-recap")).toBeVisible();
  expect(page.url()).toBe(url);
});

test("« Passer » à tout moment mène au récapitulatif", async () => {
  await ouvrirBonus(page); // sur le paquet scellé
  await page.getByTestId("skip").click();
  await expect(page.getByTestId("pack-recap")).toBeVisible();
  await expect(page.getByTestId("recap-card")).toHaveCount(5);

  await ouvrirBonus(page); // pendant la découpe
  await toucher(page);
  await expect(page.getByTestId("sealed-pack")).toHaveAttribute("data-stage", "ready");
  await page.getByTestId("skip").click();
  await expect(page.getByTestId("pack-recap")).toBeVisible();

  await ouvrirBonus(page); // pendant la révélation
  await toucher(page);
  await dechirer(page);
  await page.getByTestId("reveal-card").click();
  await page.getByTestId("skip").click();
  await expect(page.getByTestId("pack-recap")).toBeVisible();
});

test("clavier : Espace maintenu ouvre le paquet ; relâché trop tôt, rien ne se passe", async () => {
  await ouvrirBonus(page);
  const pack = page.getByTestId("sealed-pack");
  await pack.focus();
  await page.keyboard.press("Enter"); // approche
  await expect(pack).toHaveAttribute("data-stage", "ready");
  await pack.focus();
  await page.keyboard.down(" ");
  await page.waitForTimeout(300);
  await page.keyboard.up(" ");
  await expect(page.getByTestId("cut-hint")).toHaveText("Repars du bord gauche, puis glisse sans relâcher");
  await expect(pack).toHaveAttribute("data-stage", "ready");
  await page.keyboard.down(" ");
  await expect(page.getByTestId("reveal-card")).toBeVisible({ timeout: 10_000 });
  await page.keyboard.up(" ");
});

test("animations réduites : le parcours complet se termine", async () => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ouvrirBonus(page);
  await toucher(page);
  await dechirer(page);
  await toutReveler(page);
  await page.emulateMedia({ reducedMotion: null });
});

// Fluidité (docs/phases/plan-kollex-fluidite.md) : les onglets viennent de la mémoire du
// navigateur, sans silhouette ; après un paquet ouvert, jamais l'ancien accueil.
test("onglets sans silhouette de chargement, et accueil à jour après l'ouverture, sans recharger", async () => {
  const vu = (id: string) => page.getByTestId(id).filter({ visible: true });
  const onglet = (href: string) => page.locator(`nav a[href="${href}"]`).filter({ visible: true });
  await page.goto(`${A}/kollex`);
  await fermerBadges(page);
  await expect(vu("open-daily")).toBeVisible();
  await page.waitForLoadState("networkidle"); // onglets préparés

  await page.evaluate(() => {
    const w = window as unknown as { silhouettes: number };
    w.silhouettes = 0;
    const regarder = () => {
      if ([...document.querySelectorAll('[data-testid="squelette"]')].some((e) => e.checkVisibility())) w.silhouettes++;
      requestAnimationFrame(regarder);
    };
    regarder();
  });
  for (const [href, id] of [["/kollex/collection", "collection"], ["/kollex/classement", "leaderboard"], ["/kollex/profil", "profile"], ["/kollex", "open-daily"]]) {
    await onglet(href).click();
    await expect(page).toHaveURL(`${A}${href}`);
    await expect(vu(id)).toBeVisible();
  }
  expect(await page.evaluate(() => (window as unknown as { silhouettes: number }).silhouettes), "silhouettes vues").toBe(0);

  await vu("open-daily").click();
  await expect(vu("pack-opening")).toHaveAttribute("data-hydrated", "true");
  await page.getByTestId("skip").filter({ visible: true }).click();
  await expect(vu("pack-recap")).toBeVisible();
  await fermerBadges(page);
  await onglet("/kollex").click();
  await expect(vu("next-pack")).toBeVisible();
  await expect(vu("open-daily")).toHaveCount(0);
});
