// KOLLEX (retour de recette K7, 22/12/2026) : jeu pas encore lancé (demo-c du seed).
// Le membre voit « Ton CSE prépare le jeu » ; l'admin voit « Lancez d'abord le jeu » et un
// bouton qui ouvre la visite guidée de la page de lancement.
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { demanderConnexion, dernierEmail } from "./mailpit";

const C = `http://demo-c.${ROOT_DOMAIN}`;

async function seConnecter(page: Page, email: string, ip: string) {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await demanderConnexion(page, C, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

test("membre : écran d'attente, sans bouton de lancement", async ({ page }) => {
  await seConnecter(page, "membre@demo-c.test", "10.32.0.1");
  await page.goto(`${C}/kollex`);
  const attente = page.getByTestId("waiting-screen");
  await expect(attente).toContainText("Ton CSE prépare le jeu");
  await expect(attente).toContainText("ton premier paquet t'attendra");
  await expect(page.getByTestId("waiting-launch")).toHaveCount(0);
});

test("admin : « Lancez d'abord le jeu », puis visite guidée de la page de lancement", async ({ page }) => {
  await seConnecter(page, "admin@demo-c.test", "10.32.0.2");
  await page.goto(`${C}/kollex`);
  const attente = page.getByTestId("waiting-screen");
  await expect(attente).toContainText("Lancez d'abord le jeu");
  await expect(attente).not.toContainText("ton premier paquet t'attendra");
  await page.getByTestId("waiting-launch").click();
  await expect(page).toHaveURL(`${C}/kollex/admin/lancement?visite=1`);

  const visite = page.getByTestId("visite-lancement");
  const titres = ["La page de lancement", "Les vérifications", "Le catalogue", "Les membres", "Lancer le jeu"];
  for (const [i, titre] of titres.entries()) {
    await expect(visite.getByRole("dialog")).toContainText(titre);
    await expect(visite).toContainText(`${i + 1} / ${titres.length}`);
    await page.getByTestId("visite-suivant").click();
  }
  await expect(visite).toHaveCount(0);
  await expect(page).toHaveURL(`${C}/kollex/admin/lancement`);
  // Le jeu n'est pas lancé par la visite.
  await expect(page.getByTestId("launch-page")).toBeVisible();

  // La visite revient avec ?visite=1 ; Échap la ferme.
  await page.goto(`${C}/kollex/admin/lancement?visite=1`);
  await expect(visite.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(visite).toHaveCount(0);
});

