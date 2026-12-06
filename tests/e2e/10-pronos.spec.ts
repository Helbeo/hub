// PRONOS (P4a) : écrans salarié. Seed local : concours « Coupe de démonstration » sur
// demo-a (2 matchs à venir, 1 terminé, 1 finale à l'affiche inconnue, 1 question oui/non),
// règlement version 1, aucun pronostic. Parcours : à faire, saisie − / +, fenêtre
// « Je participe » (règlement à accepter), modification, question close, contraste.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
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

test("membre de demo-a : à faire, premier prono avec acceptation du règlement, modification, question close", async ({ page }) => {
  test.setTimeout(120_000);
  const problemes: string[] = [];
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.10.0.1" });
  await seConnecter(page, A, "membre@demo-a.test");

  // Liste : 3 questions à faire (2 matchs + 1 question libre ; la finale n'a pas encore d'affiche).
  await page.goto(`${A}/pronos`);
  await expect(page.getByRole("heading", { name: "PRONOS", exact: true })).toBeVisible();
  await expect(page.getByTestId("a-faire").getByRole("link")).toHaveCount(3);
  await expect(page.getByTestId("compteur-a-faire")).toHaveText("3 à faire");
  problemes.push(...(await contraste(page)));
  await capturer(page, "20-pronos-liste");

  // Concours : questions ouvertes dans l'ordre des clôtures, barème, règlement.
  await page.getByTestId("concours").click();
  await expect(page.getByRole("heading", { name: "Coupe de démonstration" })).toBeVisible();
  await expect(page.getByTestId("bareme")).toHaveText("Score exact : 3 pts · Bon résultat : 1 pt");
  const questions = page.getByTestId("question");
  await expect(questions).toHaveCount(3);
  const premiere = questions.first();
  await expect(premiere).toContainText("Portugal – Italie");

  // Score 2 – 1 avec les boutons + ; « − » désactivé à 0.
  await expect(premiere.getByRole("button", { name: "Portugal : un but de moins" })).toBeDisabled();
  await premiere.getByRole("button", { name: "Portugal : un but de plus" }).click();
  await premiere.getByRole("button", { name: "Portugal : un but de plus" }).click();
  await premiere.getByRole("button", { name: "Italie : un but de plus" }).click();
  await expect(premiere.getByLabel("Portugal : buts")).toHaveText("2");
  await expect(premiere.getByLabel("Italie : buts")).toHaveText("1");
  problemes.push(...(await contraste(page)));
  await capturer(page, "21-pronos-saisie");

  // Premier prono : la fenêtre « Je participe » montre le règlement ; bouton actif une fois accepté.
  await premiere.getByRole("button", { name: "Enregistrer" }).click();
  const fenetre = page.getByTestId("fenetre-participation");
  await expect(fenetre).toBeVisible();
  await expect(fenetre.getByTestId("texte-reglement")).toContainText("Concours gratuit, sans mise");
  await expect(fenetre.getByRole("button", { name: "Je participe" })).toBeDisabled();
  problemes.push(...(await contraste(page)));
  await capturer(page, "22-pronos-je-participe");
  await fenetre.getByLabel("J'accepte le règlement").check();
  await fenetre.getByRole("button", { name: "Je participe" }).click();
  await expect(fenetre).toBeHidden();
  await expect(premiere.getByTestId("message-saisie")).toHaveText("Pronostic enregistré.");

  // Rechargé : valeurs gardées, bouton « Modifier mon prono ».
  await page.reload();
  const apres = page.getByTestId("question").first();
  await expect(apres.getByLabel("Portugal : buts")).toHaveText("2");
  await expect(apres.getByLabel("Italie : buts")).toHaveText("1");
  await expect(apres.getByRole("button", { name: "Modifier mon prono" })).toBeVisible();

  // Modification : 3 – 1, sans nouvelle fenêtre (règlement déjà accepté).
  await apres.getByRole("button", { name: "Portugal : un but de plus" }).click();
  await apres.getByRole("button", { name: "Modifier mon prono" }).click();
  await expect(apres.getByTestId("message-saisie")).toHaveText("Pronostic enregistré.");
  await expect(page.getByTestId("fenetre-participation")).toHaveCount(0);

  // Question oui/non : réponse obligatoire, puis enregistrée sans fenêtre.
  const ouiNon = page.getByTestId("question").filter({ hasText: "prolongation" });
  await ouiNon.getByRole("button", { name: "Enregistrer" }).click();
  await expect(ouiNon.getByTestId("message-saisie")).toHaveText("Choisissez une réponse.");
  await ouiNon.getByRole("radio", { name: "Non" }).click();
  await ouiNon.getByRole("button", { name: "Enregistrer" }).click();
  await expect(ouiNon.getByTestId("message-saisie")).toHaveText("Pronostic enregistré.");

  // Questions closes : match terminé (score final, pas de prono) et finale sans affiche.
  const closes = page.getByTestId("question-close");
  await expect(closes.filter({ hasText: "Italie – Japon" })).toContainText("Score final : 2 – 1");
  await expect(closes.filter({ hasText: "Italie – Japon" })).toContainText("Mon prono : aucun");
  await expect(closes.filter({ hasText: "Vainqueur A – Vainqueur B" })).toContainText("Affiche pas encore connue.");

  // Liste : plus qu'une question à faire.
  await page.getByRole("link", { name: "Tous les concours" }).click();
  await expect(page.getByTestId("compteur-a-faire")).toHaveText("1 à faire");

  expect(problemes).toEqual([]);
});

test("concours inconnu ou mal formé → introuvable", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.10.1.1" });
  await seConnecter(page, A, "admin@demo-a.test");
  for (const chemin of ["/pronos/00000000-0000-4000-8000-000000000000", "/pronos/pas-un-identifiant"]) {
    await page.goto(`${A}${chemin}`);
    await expect(page.getByRole("heading", { name: "Page introuvable" }), chemin).toBeVisible();
  }
});
