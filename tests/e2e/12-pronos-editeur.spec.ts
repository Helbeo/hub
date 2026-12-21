// PRONOS (P6) : écran Éditeur des scores, dans la console (admin.<domaine>/pronos). Seed local :
// « Coupe de démonstration » au catalogue (Portugal – Italie et Brésil – Japon à venir,
// Italie – Japon terminé 2-1, finale à affiche inconnue). super@hub.test est
// super-admin, membre d'aucun CSE ; admin@demo-a.test est admin du CSE.
// Le test remet le catalogue dans son état de départ (autres specs, captures).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const PLATEFORME = `http://admin.${ROOT_DOMAIN}`;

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

test("refus : membre et admin du CSE n'ont ni le lien ni l'écran Éditeur", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.12.0.1" });
  for (const email of ["membre@demo-a.test", "admin@demo-a.test"]) {
    await page.context().clearCookies();
    await seConnecter(page, A, email);
    await page.goto(`${A}/pronos`);
    await expect(page.getByRole("heading", { name: "PRONOS", exact: true })).toBeVisible();
    await expect(page.getByTestId("lien-editeur")).toHaveCount(0);
    await page.goto(`${A}/pronos/editeur`);
    await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  }
});

test("super-admin : corrige un score, complète une affiche, déplace un match", async ({ page }) => {
  test.setTimeout(150_000);
  const problemes: string[] = [];
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.12.0.2" });
  // Sans session super-admin : la page de la console renvoie à sa connexion.
  await page.goto(`${PLATEFORME}/pronos`);
  await expect(page).toHaveURL(`${PLATEFORME}/connexion`);
  await seConnecter(page, PLATEFORME, "super@hub.test");
  await page.getByRole("link", { name: "Scores PRONOS" }).first().click();
  await expect(page.getByRole("heading", { name: "Scores des matchs" })).toBeVisible();
  problemes.push(...(await contraste(page)));
  await page.getByTestId("competition-editeur").filter({ hasText: "Coupe de démonstration" }).click();
  await expect(page.getByRole("heading", { name: "Coupe de démonstration 2026" })).toBeVisible();
  const matchs = page.getByTestId("match-editeur");
  await expect(matchs).toHaveCount(4);

  // Correction d'un score (match terminé), puis retour au score officiel.
  const termine = matchs.filter({ hasText: "Italie – Japon" });
  await expect(termine.getByTestId("score-match")).toHaveText("Score : 2 – 1");
  await termine.getByText("Résultat et statut").click();
  const resultat = termine.getByTestId("formulaire-resultat");
  await resultat.getByLabel("Japon").fill("");
  await resultat.getByRole("button", { name: "Enregistrer le résultat" }).click();
  await expect(resultat.getByRole("alert")).toHaveText("Score : renseignez les deux équipes.");
  await expect(resultat.getByLabel("Italie")).toHaveValue("2");
  await resultat.getByLabel("Japon").fill("2");
  await resultat.getByRole("button", { name: "Enregistrer le résultat" }).click();
  await expect(resultat.getByRole("status")).toContainText("Résultat enregistré");
  await expect(termine.getByTestId("score-match")).toHaveText("Score : 2 – 2");

  // Terminer un match à venir : refusé par la base (les pronos seraient révélés avant l'heure).
  const avenir = matchs.filter({ hasText: "Brésil – Japon" });
  await avenir.getByText("Résultat et statut").click();
  const r2 = avenir.getByTestId("formulaire-resultat");
  await r2.getByLabel("Statut").selectOption("termine");
  await r2.getByLabel("Brésil").fill("1");
  await r2.getByLabel("Japon").fill("0");
  await r2.getByRole("button", { name: "Enregistrer le résultat" }).click();
  await expect(r2.getByRole("alert")).toHaveText("Le coup d'envoi n'est pas passé : le match ne peut pas être en cours ni terminé.");
  await expect(avenir.getByTestId("statut-match")).toHaveText("Prévu");

  // Coup d'envoi : date passée refusée, puis déplacé d'un jour et remis.
  await avenir.getByText("Coup d'envoi", { exact: true }).click();
  const date = avenir.getByTestId("formulaire-coup-envoi");
  const champ = date.getByLabel("Nouveau coup d'envoi (heure de Paris)");
  const origine = await champ.inputValue();
  await champ.fill("2020-01-01T20:00");
  await date.getByRole("button", { name: "Déplacer le match" }).click();
  await expect(date.getByRole("alert")).toHaveText("Le nouveau coup d'envoi doit être dans le futur.");
  const lendemain = new Date(new Date(`${origine}:00Z`).getTime() + 86_400_000).toISOString().slice(0, 16);
  await champ.fill(lendemain);
  await date.getByRole("button", { name: "Déplacer le match" }).click();
  await expect(date.getByRole("status")).toHaveText("Coup d'envoi déplacé.");
  await champ.fill(origine);
  await date.getByRole("button", { name: "Déplacer le match" }).click();
  await expect(date.getByRole("status")).toHaveText("Coup d'envoi déplacé.");

  // Affiche de la finale : complétée, puis remise « à déterminer » (aucun prono dessus).
  // Repérée par sa phase : son intitulé change avec l'affiche.
  const finale = matchs.filter({ hasText: "Finale ·" });
  await expect(finale).toContainText("Vainqueur A – Vainqueur B");
  const affiche = finale.getByTestId("formulaire-affiche");
  await affiche.getByLabel("Équipe à domicile").selectOption({ label: "Portugal" });
  await affiche.getByLabel("Équipe à l'extérieur").selectOption({ label: "Portugal" });
  await affiche.getByRole("button", { name: "Enregistrer l'affiche" }).click();
  await expect(affiche.getByRole("alert")).toHaveText("Choisissez deux équipes différentes.");
  await affiche.getByLabel("Équipe à l'extérieur").selectOption({ label: "Brésil" });
  await affiche.getByRole("button", { name: "Enregistrer l'affiche" }).click();
  await expect(finale).toContainText("Portugal – Brésil");
  problemes.push(...(await contraste(page)));
  await capturer(page, "30-pronos-editeur");
  // Affiche complète : la section se replie ; on la rouvre pour remettre « à déterminer ».
  await finale.getByText("Affiche", { exact: true }).click();
  await affiche.getByLabel("Équipe à domicile").selectOption("");
  await affiche.getByLabel("Équipe à l'extérieur").selectOption("");
  await affiche.getByRole("button", { name: "Enregistrer l'affiche" }).click();
  await expect(finale).toContainText("Vainqueur A – Vainqueur B");

  // Score officiel remis (2-1).
  await resultat.getByLabel("Japon").fill("1");
  await resultat.getByRole("button", { name: "Enregistrer le résultat" }).click();
  await expect(termine.getByTestId("score-match")).toHaveText("Score : 2 – 1");

  expect(problemes).toEqual([]);
});
