// Sondages et votes (migration 28) : l'admin de demo-a crée un sondage (3 choix), un membre
// vote depuis /sondages et voit les résultats, change son vote ; l'admin voit les totaux
// (jamais qui a voté quoi), clôt le sondage puis le supprime. demo-b (module non activé)
// n'a ni tuile ni page. Chaque test simule sa propre IP (limite de 20 essais par heure).
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const B = `http://demo-b.${ROOT_DOMAIN}`;
const n = Date.now();

const depuisIp = (page: Page, ip: string) => page.setExtraHTTPHeaders({ "x-forwarded-for": ip });

async function seConnecter(page: Page, origine: string, email: string) {
  await demanderConnexion(page, origine, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

test("l'admin crée un sondage, un membre vote et voit les résultats, l'admin clôt puis supprime", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const question = `Quelle sortie en janvier ${n} ?`;
  await depuisIp(page, "10.19.0.1");
  await seConnecter(page, A, "admin@demo-a.test");

  // Lien « Sondages » dans l'administration (module actif), puis création.
  await page.goto(`${A}/admin/invitations`);
  await page.getByRole("link", { name: "Sondages", exact: true }).click();
  await page.waitForURL(`${A}/sondages/admin`);
  await page.getByRole("link", { name: "Nouveau sondage" }).click();
  await page.getByLabel("Question").fill(question);
  await page.getByLabel("Choix 1", { exact: true }).fill("Bowling");
  await page.getByLabel("Choix 2", { exact: true }).fill("Karting");
  await page.getByRole("button", { name: "Ajouter un choix" }).click();
  await page.getByLabel("Choix 3", { exact: true }).fill("Escape game");
  await page.getByRole("button", { name: "Publier le sondage" }).click();
  await page.waitForURL(/\/sondages\/admin\/[0-9a-f-]{36}$/);
  const adresseAdmin = page.url();
  await expect(page.getByRole("heading", { name: question })).toBeVisible();
  await expect(page.getByTestId("votants")).toHaveText("Aucun vote pour l'instant");

  // Un membre : tuile Sondages sur l'accueil, vote, résultats après son vote.
  const membre = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const pm = await membre.newPage();
  await depuisIp(pm, "10.19.0.2");
  await seConnecter(pm, A, "membre@demo-a.test");
  await pm.getByTestId("tuile-module").filter({ hasText: "Sondages" }).click();
  await pm.waitForURL(`${A}/sondages`);
  await expect(pm.getByRole("link", { name: "Gérer les sondages" })).toHaveCount(0);
  const carte = pm.getByTestId("sondage").filter({ hasText: question });
  await expect(carte.getByRole("button", { name: "Voter" })).toBeDisabled();
  await carte.getByRole("radio", { name: "Karting" }).check();
  await carte.getByRole("button", { name: "Voter" }).click();
  await expect(carte.getByTestId("a-vote")).toHaveText("Vous avez voté");
  await expect(carte.getByTestId("votants")).toHaveText("1 votant");
  await expect(carte.getByTestId("pourcentage")).toHaveText(["0 %", "100 %", "0 %"]);
  await capturer(pm, "40-sondages-salarie");

  // Changer son vote.
  await carte.getByRole("button", { name: "Modifier mon vote" }).click();
  await carte.getByRole("radio", { name: "Bowling" }).check();
  await carte.getByRole("button", { name: "Enregistrer mon vote" }).click();
  await expect(carte.getByTestId("pourcentage")).toHaveText(["100 %", "0 %", "0 %"]);

  // L'admin voit les totaux ; les choix sont figés ; il clôt le sondage.
  await page.goto(adresseAdmin);
  await expect(page.getByTestId("votants")).toHaveText("1 votant");
  await expect(page.getByTestId("pourcentage")).toHaveText(["100 %", "0 %", "0 %"]);
  await expect(page.getByTestId("choix-verrouilles")).toBeVisible();
  await page.getByRole("button", { name: "Clore le sondage" }).click();
  await expect(page.getByRole("button", { name: "Rouvrir le sondage" })).toBeVisible();
  await expect(page.getByTestId("etat-sondage")).toHaveText("Sondage clos");
  await capturer(page, "41-sondages-admin");

  // Le membre voit le sondage dans « Sondages terminés », sans bouton de vote.
  await pm.goto(`${A}/sondages`);
  const termine = pm.getByTestId("sondage").filter({ hasText: question });
  await expect(termine.getByTestId("etat-sondage")).toHaveText("Sondage clos");
  await expect(termine.getByRole("button", { name: "Modifier mon vote" })).toHaveCount(0);
  await expect(termine.getByTestId("pourcentage")).toHaveText(["100 %", "0 %", "0 %"]);

  // Suppression avec confirmation.
  await page.getByRole("button", { name: "Supprimer le sondage" }).click();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await page.waitForURL(`${A}/sondages/admin`);
  await expect(page.getByTestId("sondage-admin").filter({ hasText: question })).toHaveCount(0);
  await pm.goto(`${A}/sondages`);
  await expect(pm.getByTestId("sondage").filter({ hasText: question })).toHaveCount(0);
  await membre.close();
});

test("demo-b (module non activé) : ni tuile ni page Sondages", async ({ page }) => {
  await depuisIp(page, "10.19.1.1");
  await seConnecter(page, B, "admin@demo-b.test");
  await expect(page.getByTestId("tuile-module")).toHaveCount(0);
  await page.goto(`${B}/sondages`);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  await page.goto(`${B}/sondages/admin`);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
});
