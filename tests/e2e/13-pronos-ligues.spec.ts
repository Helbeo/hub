// PRONOS (P8) : mini-ligues gérées par l'admin du CSE seul. Seed local : concours
// « Coupe de démonstration » ouvert sur demo-a, avec deux participants (Admin Démo A,
// Second Admin Démo A).
// Parcours : l'admin crée une ligue, y ajoute les deux participants, voit son classement ;
// la ligue apparaît dans « Mes ligues » ; un membre du CSE hors ligue ne la trouve pas ;
// remise à zéro des points, retrait d'un membre, suppression.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;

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

/** Déplie la ligue si besoin (une mise à jour de la page peut la replier). */
async function ouvrir(ligue: Locator) {
  if (!(await ligue.locator("details").evaluate((d) => (d as HTMLDetailsElement).open))) {
    await ligue.locator("summary").click();
  }
}

test("admin de demo-a : crée une ligue, choisit ses membres, remet à zéro, supprime", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const problemes: string[] = [];
  const nom = `Ligue e2e ${Date.now()}`;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.13.0.1" });
  await seConnecter(page, A, "admin@demo-a.test");

  await page.goto(`${A}/pronos/admin`);
  await page.getByTestId("concours-admin").filter({ hasText: /^Coupe de démonstration/ }).click();
  await page.getByRole("link", { name: "Ligues" }).click();
  await expect(page.getByRole("heading", { name: "Ligues" })).toBeVisible();

  // Création : ligue vide.
  const formulaire = page.getByTestId("formulaire-ligue");
  await formulaire.getByLabel("Nom de la ligue").fill(nom);
  await formulaire.getByRole("button", { name: "Créer la ligue" }).click();
  await expect(formulaire.getByRole("status")).toHaveText(`Ligue « ${nom} » créée. Ajoutez-y des participants.`);
  const ligue = page.getByTestId("ligue-admin").filter({ hasText: nom });
  await expect(ligue.locator("summary")).toHaveText(`${nom} · 0 membre`);

  // Membres : les deux participants du seed.
  await ouvrir(ligue);
  await expect(ligue.getByTestId("periode-ligue")).toHaveText("Points comptés depuis le début du concours.");
  const ajout = ligue.getByTestId("formulaire-membres");
  await ajout.getByRole("button", { name: "Ajouter à la ligue" }).click();
  await expect(ajout.getByRole("alert")).toHaveText("Choisissez au moins un participant.");
  await ajout.getByLabel("Admin Démo A", { exact: true }).check();
  await ajout.getByLabel("Second Admin Démo A", { exact: true }).check();
  await ajout.getByRole("button", { name: "Ajouter à la ligue" }).click();
  await expect(ligue.locator("summary")).toHaveText(`${nom} · 2 membres`);
  await ouvrir(ligue);
  await expect(ligue.getByTestId("membre-ligue")).toHaveCount(2);
  // Les participants déjà membres ne sont plus proposés (d'autres tests peuvent en avoir ajouté).
  await expect(ligue.getByLabel("Admin Démo A", { exact: true })).toHaveCount(0);
  problemes.push(...(await contraste(page)));
  await capturer(page, "31-pronos-admin-ligues");

  // Classement de la ligue : les deux membres, période depuis le début.
  await ligue.getByRole("link", { name: "Voir le classement de la ligue" }).click();
  await expect(page.getByRole("heading", { name: nom })).toBeVisible();
  const classement = page.getByTestId("classement");
  await expect(classement).toContainText("Admin Démo A");
  await expect(classement).toContainText("Second Admin Démo A");
  await expect(page.getByTestId("page-ligue").getByTestId("periode-ligue")).toContainText("2 membres · Points comptés depuis le début du concours.");
  const urlLigue = page.url();
  problemes.push(...(await contraste(page)));
  await capturer(page, "32-pronos-ligue");

  // « Mes ligues » sur la page du concours.
  await page.getByRole("link", { name: "Retour au concours" }).click();
  await page.getByTestId("mes-ligues").getByRole("link", { name: nom }).click();
  await expect(page.getByRole("heading", { name: nom })).toBeVisible();

  // Un membre du CSE hors de la ligue : introuvable, et rien dans « Mes ligues ».
  const autre = await browser.newPage();
  await autre.setExtraHTTPHeaders({ "x-forwarded-for": "10.13.0.2" });
  await seConnecter(autre, A, "membre@demo-a.test");
  await autre.goto(urlLigue);
  await expect(autre.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  await autre.goto(urlLigue.replace(/\/ligue\/.*$/, ""));
  await expect(autre.getByTestId("concours-page")).toBeVisible();
  await expect(autre.getByTestId("mes-ligues")).toHaveCount(0);
  await autre.close();

  // Remise à zéro, retrait d'un membre, suppression.
  await page.goto(`${A}/pronos/admin`);
  await page.getByTestId("concours-admin").filter({ hasText: /^Coupe de démonstration/ }).click();
  await page.getByRole("link", { name: "Ligues" }).click();
  await ouvrir(ligue);
  await ligue.getByRole("button", { name: "Remettre les points à zéro" }).click();
  await page.getByTestId("confirmation").getByRole("button", { name: "Remettre à zéro" }).click();
  await ouvrir(ligue);
  await expect(ligue.getByTestId("periode-ligue")).toContainText("Points remis à zéro le");

  await ligue.getByTestId("membre-ligue").filter({ hasText: "Second Admin Démo A" }).getByRole("button", { name: "Retirer" }).click();
  await expect(ligue.locator("summary")).toHaveText(`${nom} · 1 membre`);

  await ouvrir(ligue);
  await ligue.getByRole("button", { name: "Supprimer la ligue" }).click();
  await page.getByTestId("confirmation").getByRole("button", { name: "Supprimer" }).click();
  await expect(ligue).toHaveCount(0);
  await page.goto(urlLigue);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();

  expect(problemes, "contraste des écrans des ligues").toEqual([]);
});

test("salarié de demo-a : pas d'accès à la gestion des ligues", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.13.1.1" });
  await seConnecter(page, A, "membre@demo-a.test");
  await page.goto(`${A}/pronos`);
  await expect(page.getByTestId("module-pronos")).toBeVisible();
  await expect(page.getByTestId("lien-admin-pronos")).toHaveCount(0);
  await page.goto(`${A}/pronos/admin`);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
});
