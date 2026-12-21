// PRONOS (P4a, P4b) : écrans salarié. Seed local : concours « Coupe de démonstration » sur
// demo-a (2 matchs à venir, 1 terminé, 1 finale à l'affiche inconnue, 1 question oui/non),
// règlement version 1. membre@demo-a.test n'a aucun pronostic ; admin (2-1 sur le match
// terminé, 0-0 sur Portugal – Italie) et second admin (1-0) participent, classement calculé.
// P4a : à faire, saisie − / +, fenêtre « Je participe », modification, question close.
// P4b : classement, pronos des autres une fois révélés (jamais avant), fiche participant.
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

test("admin de demo-a (participant) : rang, classement, pronos révélés des autres, fiche participant", async ({ page }) => {
  test.setTimeout(120_000);
  const problemes: string[] = [];
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.10.2.1" });
  await seConnecter(page, A, "admin@demo-a.test");

  // Liste : mon rang dans le concours.
  await page.goto(`${A}/pronos`);
  await expect(page.getByTestId("mon-rang")).toHaveText("· 1er, 3 pts");

  // Concours : extrait du classement, ma ligne mise en avant.
  await page.getByTestId("concours").click();
  const bloc = page.getByTestId("bloc-classement");
  await expect(bloc.getByTestId("ma-ligne")).toContainText("Admin Démo A (moi)");
  await expect(bloc.getByTestId("ligne-classement")).toContainText("Second Admin Démo A");
  await expect(bloc).toContainText("2 participants");
  problemes.push(...(await contraste(page)));
  await capturer(page, "23-pronos-concours-classement");

  // Match à venir : pas de lien, et la page des pronos ne montre rien avant le coup d'envoi.
  const aVenir = page.getByTestId("question").filter({ hasText: "Portugal – Italie" });
  const idAVenir = (await aVenir.getAttribute("id"))!.replace(/^q-/, "");
  const concoursUrl = page.url();

  // Match terminé : pronos des autres, nominatifs, avec la répartition.
  const termine = page.getByTestId("question-close").filter({ hasText: "Italie – Japon" });
  await termine.getByRole("link", { name: "Voir les pronos des autres" }).click();
  await expect(page.getByRole("heading", { name: "Les pronos" })).toBeVisible();
  await expect(page.getByTestId("repartition").getByRole("listitem")).toHaveCount(2);
  const autres = page.getByTestId("pronos-autres").getByRole("listitem");
  await expect(autres).toHaveCount(2);
  await expect(autres.nth(0)).toContainText("Admin Démo A (moi)");
  await expect(autres.nth(0)).toContainText("2 – 1");
  await expect(autres.nth(0)).toContainText("3 pts");
  await expect(autres.nth(1)).toContainText("Second Admin Démo A");
  await expect(autres.nth(1)).toContainText("1 – 0");
  await expect(autres.nth(1)).toContainText("1 pt");
  problemes.push(...(await contraste(page)));
  await capturer(page, "24-pronos-reveles");

  await page.goto(`${concoursUrl}/question/${idAVenir}`);
  await expect(page.getByText("Les pronos des autres seront visibles au coup d'envoi.")).toBeVisible();
  await expect(page.getByTestId("pronos-autres")).toHaveCount(0);
  await expect(page.getByTestId("repartition")).toHaveCount(0);

  // Classement complet, puis fiche d'un autre participant : son historique révélé.
  await page.goto(concoursUrl);
  await page.getByRole("link", { name: "Classement complet" }).click();
  await expect(page.getByRole("heading", { name: "Classement" })).toBeVisible();
  await expect(page.getByTestId("classement").getByRole("row")).toHaveCount(3);
  problemes.push(...(await contraste(page)));
  await page.getByRole("link", { name: "Second Admin Démo A" }).click();
  await expect(page.getByRole("heading", { name: "Second Admin Démo A" })).toBeVisible();
  await expect(page.getByTestId("resume-participant")).toContainText("2e");
  const lignes = page.getByTestId("ligne-historique");
  await expect(lignes).toHaveCount(1);
  await expect(lignes.first()).toContainText("Italie – Japon");
  await expect(lignes.first()).toContainText("+1 pt");
  await expect(lignes.first()).toContainText("Total 1");
  problemes.push(...(await contraste(page)));
  await capturer(page, "25-pronos-fiche");

  // Ma fiche : « Mes points » ; mon prono à venir (0-0) n'y figure pas encore.
  await page.goto(concoursUrl);
  await page.getByRole("link", { name: "Mes points" }).click();
  await expect(page.getByRole("heading", { name: "Mes points" })).toBeVisible();
  await expect(page.getByTestId("ligne-historique")).toHaveCount(1);
  await expect(page.getByTestId("ligne-historique").first()).toContainText("+3 pts");

  // Participant ou question inconnus → introuvable.
  for (const suite of ["participant/00000000-0000-4000-8000-000000000000", "question/00000000-0000-4000-8000-000000000000", "participant/x"]) {
    await page.goto(`${concoursUrl}/${suite}`);
    await expect(page.getByRole("heading", { name: "Page introuvable" }), suite).toBeVisible();
  }

  expect(problemes).toEqual([]);
});
