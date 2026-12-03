// Résolution du CSE (T3) : sous-domaine, ?cse= en local, en-tête forgé ignoré,
// CSE inconnu ou absent → 404 « CSE introuvable » (même page dans les deux cas).
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";

const titre = (page: Page) => page.getByRole("heading", { level: 1 });

test("demo-a.localhost affiche demo-a, demo-b.localhost affiche demo-b", async ({ page }) => {
  for (const [cse, nom] of [["demo-a", "CSE Démo A"], ["demo-b", "CSE Démo B"]]) {
    const reponse = await page.goto(`http://${cse}.${ROOT_DOMAIN}/`);
    expect(reponse?.status()).toBe(200);
    await expect(titre(page)).toHaveText(nom);
  }
});

test("en local, ?cse=demo-b choisit le CSE et le cookie le garde", async ({ page, context }) => {
  const reponse = await page.goto(`http://${ROOT_DOMAIN}/?cse=demo-b`);
  expect(reponse?.status()).toBe(200);
  await expect(titre(page)).toHaveText("CSE Démo B");

  const cookie = (await context.cookies()).find((c) => c.name === "hub_cse");
  expect(cookie?.value).toBe("demo-b");
  expect(cookie?.httpOnly).toBe(true);

  // Page suivante sans ?cse= : le cookie garde le choix.
  await page.goto(`http://${ROOT_DOMAIN}/`);
  await expect(titre(page)).toHaveText("CSE Démo B");
});

test("?cse= d'un CSE inconnu : 404, et aucun cookie mémorisé", async ({ page, context }) => {
  const reponse = await page.goto(`http://${ROOT_DOMAIN}/?cse=inconnu`);
  expect(reponse?.status()).toBe(404);
  await expect(titre(page)).toHaveText("CSE introuvable");
  expect((await context.cookies()).find((c) => c.name === "hub_cse")).toBeUndefined();
});

test("un en-tête x-hub-cse forgé est ignoré", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-hub-cse": "demo-a" });

  // Sans CSE dans l'adresse : comme sans en-tête, 404.
  const sansCse = await page.goto(`http://${ROOT_DOMAIN}/`);
  expect(sansCse?.status()).toBe(404);
  await expect(titre(page)).toHaveText("CSE introuvable");

  // Sur un autre sous-domaine : c'est le sous-domaine qui compte.
  const autre = await page.goto(`http://demo-b.${ROOT_DOMAIN}/`);
  expect(autre?.status()).toBe(200);
  await expect(titre(page)).toHaveText("CSE Démo B");
});

test("sous-domaine inconnu ou absent : 404, même page, aucun indice", async ({ page }) => {
  const contenus: string[] = [];
  for (const url of [`http://inconnu.${ROOT_DOMAIN}/`, `http://${ROOT_DOMAIN}/`, `http://www.${ROOT_DOMAIN}/`]) {
    const reponse = await page.goto(url);
    expect(reponse?.status(), url).toBe(404);
    await expect(titre(page)).toHaveText("CSE introuvable");
    const texte = await page.locator("body").innerText();
    expect(texte).not.toContain("demo-a");
    expect(texte).not.toContain("demo-b");
    contenus.push(await reponse!.text());
  }
  expect(new Set(contenus).size, "la même page pour un CSE inconnu et pour l'absence de CSE").toBe(1);
});
