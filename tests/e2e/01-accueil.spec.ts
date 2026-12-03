// Test de fumée : la page d'accueil d'un CSE s'affiche, avec ses en-têtes de sécurité ;
// le manifeste PWA et robots.txt restent servis sans CSE.
import { expect, test } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";

test("la page d'accueil de demo-a affiche le nom du CSE", async ({ page }) => {
  const reponse = await page.goto(`http://demo-a.${ROOT_DOMAIN}/`);
  expect(reponse?.status()).toBe(200);
  await expect(page).toHaveTitle("HUB");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("CSE Démo A");

  const entetes = reponse!.headers();
  expect(entetes["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(entetes["x-robots-tag"]).toContain("noindex");
});

test("le manifeste PWA est servi, même sans CSE", async ({ request }) => {
  const reponse = await request.get("/manifest.webmanifest");
  expect(reponse.ok()).toBe(true);
  expect((await reponse.json()).name).toBe("HUB");
});

test("robots.txt est servi, même sans CSE", async ({ request }) => {
  const reponse = await request.get("/robots.txt");
  expect(reponse.status()).toBe(200);
  expect(await reponse.text()).toContain("Disallow: /");
});
