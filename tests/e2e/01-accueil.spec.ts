// Test de fumée : la page d'accueil du socle s'affiche, avec ses en-têtes de sécurité.
import { expect, test } from "@playwright/test";

test("la page d'accueil affiche « HUB — socle »", async ({ page }) => {
  const reponse = await page.goto("/");
  expect(reponse?.status()).toBe(200);
  await expect(page).toHaveTitle("HUB");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("HUB — socle");

  const entetes = reponse!.headers();
  expect(entetes["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(entetes["x-robots-tag"]).toContain("noindex");
});

test("le manifeste PWA est servi", async ({ request }) => {
  const reponse = await request.get("/manifest.webmanifest");
  expect(reponse.ok()).toBe(true);
  expect((await reponse.json()).name).toBe("HUB");
});
