// KOLLEX (K7, recette) : cloisonnement entre CSE et secrets du jeu, repris de
// tests/e2e/05-cloisonnement.spec.ts de Kollex. Un membre de demo-a parcourt tous les écrans du
// jeu : aucune donnée de demo-b n'apparaît, ni à l'écran ni dans les réponses réseau ; aucun
// réglage caché du tirage (rattrapage, taux du ticket d'or) ; aucun nom de badge secret non obtenu.
import { expect, test } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const DEMO_B = ["CSE Démo B", "Membre Démo B", "Admin Démo B", "demo-b"];
const CACHES = ["pity", "packs_without_epic", "gold_ticket_rate", "god_pack_rate"];
const SECRETS = ["Week-end", "Lève-tôt"];

test("membre de demo-a : aucune donnée de demo-b ni réglage caché, sur tous les écrans du jeu", async ({ page }) => {
  test.setTimeout(120_000);
  const corps: string[] = [];
  page.on("response", async (r) => {
    try {
      corps.push(await r.text());
    } catch {
      // réponse sans corps (redirection…)
    }
  });
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.31.0.1" });
  await demanderConnexion(page, A, "membre@demo-a.test");
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail("membre@demo-a.test")).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
  corps.length = 0; // la page de connexion du CSE n'est pas un écran du jeu

  for (const chemin of ["/kollex", "/kollex/collection", "/kollex/joueurs", "/kollex/classement", "/kollex/echanges", "/kollex/pioche", "/kollex/notifications", "/kollex/profil/lots"]) {
    await page.goto(`${A}${chemin}`);
    await page.waitForLoadState("networkidle");
    for (const n of DEMO_B) await expect(page.locator("body"), `${chemin} : « ${n} »`).not.toContainText(n);
  }
  // Fiche d'un collègue (l'admin du CSE).
  await page.goto(`${A}/kollex/joueurs`);
  await page.getByRole("link", { name: /Admin Démo A/ }).first().click();
  await expect(page).toHaveURL(/\/kollex\/joueurs\/[0-9a-f-]{36}$/);
  await page.waitForLoadState("networkidle");

  // Profil : nombre de badges secrets restant à découvrir.
  await page.goto(`${A}/kollex/profil`);
  const aDecouvrir = await page.getByText(/badges? secrets? à découvrir|badges secrets sont découverts/).filter({ visible: true }).first().textContent();

  const tout = corps.join("\n");
  for (const n of DEMO_B) expect(tout, `réponse réseau contenant « ${n} »`).not.toContain(n);
  for (const c of CACHES) expect(tout, `réglage caché « ${c} »`).not.toContain(c);
  // Les noms des badges secrets ne circulent que s'ils sont obtenus (le membre a pu en gagner un
  // en ouvrant son paquet du jour, selon le jour et l'heure du test).
  if (aDecouvrir?.includes("2 badges secrets à découvrir")) {
    for (const s of SECRETS) expect(tout, `badge secret « ${s} »`).not.toContain(s);
  }
});
