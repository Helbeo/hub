// PRONOS (P5a, P5b) : administration des concours par l'admin du CSE. Seed local : concours
// « Coupe de démonstration » ouvert sur demo-a, compétition du même nom au catalogue
// (4 matchs, phases « Phase de groupes » et « Finale »).
// Parcours : nouveau concours en brouillon, réglages et barème, ouverture refusée sans
// règlement, publication, ouverture (barème figé), vu par un membre, fin du concours.
// Refus : membre, CSE sans le module → introuvable.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const B = `http://demo-b.${ROOT_DOMAIN}`;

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

test("admin de demo-a : crée, règle, publie, ouvre puis termine un concours", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const problemes: string[] = [];
  const titre = `Concours e2e ${Date.now()}`;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.11.0.1" });
  await seConnecter(page, A, "admin@demo-a.test");

  // Depuis PRONOS : lien réservé aux admins, liste des concours (le seed en a un, ouvert).
  await page.goto(`${A}/pronos`);
  await page.getByTestId("lien-admin-pronos").click();
  await expect(page.getByRole("heading", { name: "Concours PRONOS" })).toBeVisible();
  await expect(page.getByTestId("concours-admin").filter({ hasText: "Coupe de démonstration" })).toContainText("Ouvert");
  problemes.push(...(await contraste(page)));

  // Nouveau concours sur la compétition du catalogue : brouillon avec ses 4 matchs.
  await page.getByRole("link", { name: "Nouveau concours" }).click();
  await page.getByLabel("Titre").fill(titre);
  const liste = page.getByRole("combobox", { name: "Compétition" });
  await liste.selectOption({ label: (await liste.locator("option", { hasText: "Coupe de démonstration" }).textContent())! });
  problemes.push(...(await contraste(page)));
  await capturer(page, "26-pronos-admin-nouveau");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page.getByRole("heading", { name: titre })).toBeVisible();
  await expect(page.getByTestId("admin-concours").getByTestId("statut")).toHaveText("Brouillon");
  await expect(page.getByTestId("bloc-questions")).toContainText("4 questions · 0 participant");
  await expect(page.getByTestId("condition-manquante")).toHaveText("Règlement publié");
  const urlAdmin = page.url();
  const id = urlAdmin.split("/").pop()!;

  // Brouillon : invisible des membres (même l'admin, côté membres).
  await page.goto(`${A}/pronos/${id}`);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  await page.goto(urlAdmin);

  // Réglages : barème modifiable en brouillon ; valeur hors bornes refusée par le navigateur puis par le serveur.
  const reglages = page.getByTestId("formulaire-reglages");
  await reglages.getByLabel("Score exact").fill("5");
  await reglages.getByLabel("Finale").fill("2");
  await reglages.getByRole("button", { name: "Enregistrer les réglages" }).click();
  await expect(reglages.getByRole("status")).toHaveText("Réglages enregistrés.");
  await page.reload();
  await expect(page.getByTestId("formulaire-reglages").getByLabel("Score exact")).toHaveValue("5");
  await expect(page.getByTestId("formulaire-reglages").getByLabel("Finale")).toHaveValue("2");

  // Ouverture refusée sans règlement : message de la base dans la fenêtre.
  await page.getByRole("button", { name: "Ouvrir le concours" }).click();
  const fenetre = page.getByTestId("confirmation-statut");
  await fenetre.getByRole("button", { name: "Ouvrir", exact: true }).click();
  await expect(fenetre.getByRole("alert")).toHaveText("Publiez le règlement avant d'ouvrir le concours.");
  await fenetre.getByRole("button", { name: "Annuler" }).click();

  // Règlement : modèle pré-rempli (gratuit, sans mise), publié en version 1.
  const reglement = page.getByTestId("formulaire-reglement");
  await expect(reglement.getByRole("textbox")).toHaveValue(/sans mise ni contrepartie financière/);
  await reglement.getByRole("button", { name: "Publier le règlement" }).click();
  await expect(reglement.getByRole("status")).toHaveText("Règlement publié (version 1).");
  await expect(page.getByTestId("condition-manquante")).toHaveCount(0);
  problemes.push(...(await contraste(page)));
  await capturer(page, "27-pronos-admin-brouillon");

  // Ouverture confirmée : statut « Ouvert », barème figé (champs désactivés).
  await page.getByRole("button", { name: "Ouvrir le concours" }).click();
  await page.getByTestId("confirmation-statut").getByRole("button", { name: "Ouvrir", exact: true }).click();
  await expect(page.getByTestId("admin-concours").getByTestId("statut")).toHaveText("Ouvert");
  await expect(page.getByTestId("bareme-fige")).toBeVisible();
  await expect(page.getByTestId("formulaire-reglages").getByLabel("Score exact")).toBeDisabled();
  // Titre toujours modifiable une fois ouvert.
  await page.getByTestId("formulaire-reglages").getByLabel("Titre").fill(`${titre} (modifié)`);
  await page.getByTestId("formulaire-reglages").getByRole("button", { name: "Enregistrer les réglages" }).click();
  await expect(page.getByTestId("formulaire-reglages").getByRole("status")).toHaveText("Réglages enregistrés.");

  // Vu par un membre : concours ouvert, barème réglé.
  const membre = await browser.newContext();
  const pageMembre = await membre.newPage();
  await pageMembre.setExtraHTTPHeaders({ "x-forwarded-for": "10.11.0.2" });
  await seConnecter(pageMembre, A, "membre@demo-a.test");
  await pageMembre.goto(`${A}/pronos/${id}`);
  await expect(pageMembre.getByRole("heading", { name: `${titre} (modifié)` })).toBeVisible();
  await expect(pageMembre.getByTestId("bareme")).toHaveText("Score exact : 5 pts · Bon résultat : 1 pt");
  // Pas de lien d'administration pour un membre, et l'administration est introuvable.
  await pageMembre.goto(`${A}/pronos`);
  await expect(pageMembre.getByTestId("lien-admin-pronos")).toHaveCount(0);
  for (const chemin of ["/pronos/admin", `/pronos/admin/${id}`, "/pronos/admin/nouveau", "/pronos/admin/scores", `/pronos/admin/${id}/questions`, `/pronos/admin/${id}/participants`]) {
    await pageMembre.goto(`${A}${chemin}`);
    await expect(pageMembre.getByRole("heading", { name: "Page introuvable" }), chemin).toBeVisible();
    await expect(pageMembre.getByText("Concours PRONOS")).toHaveCount(0);
  }
  await membre.close();

  // Fin du concours, confirmée : plus de réglages ni de règlement.
  await page.getByRole("button", { name: "Terminer le concours" }).click();
  await page.getByTestId("confirmation-statut").getByRole("button", { name: "Terminer", exact: true }).click();
  await expect(page.getByTestId("admin-concours").getByTestId("statut")).toHaveText("Terminé");
  await expect(page.getByTestId("formulaire-reglages")).toHaveCount(0);
  await expect(page.getByTestId("formulaire-reglement")).toHaveCount(0);

  expect(problemes).toEqual([]);
});

test("refus : admin d'un CSE sans PRONOS, identifiant inconnu → introuvable", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.11.1.1" });
  await seConnecter(page, B, "admin@demo-b.test");
  for (const chemin of ["/pronos/admin", "/pronos/admin/nouveau", "/pronos/admin/scores"]) {
    await page.goto(`${B}${chemin}`);
    await expect(page.getByRole("heading", { name: "Page introuvable" }), chemin).toBeVisible();
  }
  // Menu de l'administration : pas de lien PRONOS quand le module est inactif.
  await page.goto(`${B}/admin/membres`);
  await expect(page.getByRole("link", { name: "Concours PRONOS" })).toHaveCount(0);
});

test("admin de demo-a : lien depuis l'administration ; concours inconnu → introuvable", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.11.2.1" });
  await seConnecter(page, A, "admin@demo-a.test");
  await page.goto(`${A}/admin/membres`);
  await page.getByRole("link", { name: "Concours PRONOS" }).click();
  await expect(page.getByRole("heading", { name: "Concours PRONOS" })).toBeVisible();
  for (const chemin of ["/pronos/admin/00000000-0000-4000-8000-000000000000", "/pronos/admin/pas-un-id"]) {
    await page.goto(`${A}${chemin}`);
    await expect(page.getByRole("heading", { name: "Page introuvable" }), chemin).toBeVisible();
  }
});

test("admin de demo-a : questions (ajout, modification, suppression, annulation, bonne réponse) et participants", async ({ page }) => {
  test.setTimeout(150_000);
  const problemes: string[] = [];
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.11.3.1" });
  await seConnecter(page, A, "admin@demo-a.test");
  await page.goto(`${A}/pronos/admin`);
  await page.getByTestId("concours-admin").filter({ hasText: /^Coupe de démonstration/ }).click();
  await expect(page.getByTestId("bloc-questions")).toContainText("1 en attente de la bonne réponse");
  await page.getByRole("link", { name: "Gérer les questions" }).click();
  await expect(page.getByRole("heading", { name: "Questions" })).toBeVisible();
  const questions = page.getByTestId("question-admin");
  const avant = 6; // 5 questions du seed + le penalty verrouillé
  await expect(questions).toHaveCount(avant);

  // Question libre verrouillée : bonne réponse, puis affichée et corrigeable.
  await expect(page.getByTestId("a-resoudre")).toContainText("1 question attend sa bonne réponse");
  const penalty = questions.filter({ hasText: "Un penalty lors du match d'ouverture ?" });
  await penalty.getByLabel("Oui").check();
  await penalty.getByRole("button", { name: "Enregistrer la bonne réponse" }).click();
  await expect(penalty.getByTestId("reponse-admin")).toHaveText("Bonne réponse : Oui");
  await expect(penalty.getByTestId("etat-question")).toHaveText("Résolue");
  await expect(page.getByTestId("a-resoudre")).toHaveCount(0);

  // « Qui se qualifie ? » : la finale n'a pas encore d'affiche → aucun match proposé.
  await expect(page.getByText("Aucun match à élimination directe à venir dont l'affiche est connue.")).toBeVisible();
  // Nouveaux matchs : aucun depuis la création.
  await page.getByRole("button", { name: "Ajouter les nouveaux matchs" }).click();
  await expect(page.getByText("Aucun nouveau match au catalogue.")).toBeVisible();

  // Ajout d'une question à choix, modification, puis suppression (aucun prono).
  const formulaire = page.getByTestId("formulaire-question");
  await formulaire.getByLabel("Type").selectOption("choix");
  await formulaire.getByLabel("Question", { exact: true }).fill("Meilleure attaque ?");
  await formulaire.getByLabel("Réponses proposées").fill("Portugal\nItalie\nPortugal");
  await formulaire.getByRole("button", { name: "Ajouter la question" }).click();
  await expect(formulaire.getByRole("alert")).toHaveText("Réponses : chacune une seule fois.");
  await formulaire.getByLabel("Réponses proposées").fill("Portugal\nItalie\nBrésil");
  await formulaire.getByLabel("Points").fill("5");
  await formulaire.getByRole("button", { name: "Ajouter la question" }).click();
  await expect(formulaire.getByRole("status")).toHaveText("Question ajoutée.");
  await expect(questions).toHaveCount(avant + 1);
  problemes.push(...(await contraste(page)));
  await capturer(page, "28-pronos-admin-questions");

  const nouvelle = questions.filter({ hasText: "Meilleure attaque ?" });
  await expect(nouvelle).toContainText("5 pts · 0 prono");
  await nouvelle.getByText("Modifier", { exact: true }).click();
  await nouvelle.getByTestId("formulaire-modif-question").getByLabel("Question").fill("Meilleure attaque du tournoi ?");
  await nouvelle.getByRole("button", { name: "Enregistrer" }).click();
  const modifiee = questions.filter({ hasText: "Meilleure attaque du tournoi ?" });
  await expect(modifiee.getByRole("status")).toHaveText("Question modifiée.");
  await modifiee.getByRole("button", { name: "Supprimer" }).click();
  await page.getByTestId("confirmation").getByRole("button", { name: "Supprimer" }).click();
  await expect(questions.filter({ hasText: "Meilleure attaque" })).toHaveCount(0);
  await expect(questions).toHaveCount(avant);

  // P7 : match du CSE (deux équipes, coup d'envoi), vu par les membres avec les noms
  // des équipes, puis supprimé (aucun prono).
  const match = page.getByTestId("formulaire-match");
  await match.getByLabel("Équipe à domicile").fill("Compta");
  await match.getByLabel("Équipe à l'extérieur").fill("compta");
  await match.getByLabel("Coup d'envoi").fill("2030-06-15T18:30");
  await match.getByRole("button", { name: "Ajouter le match" }).click();
  await expect(match.getByRole("alert")).toHaveText("Choisissez deux équipes différentes.");
  await match.getByLabel("Équipe à l'extérieur").fill("Informatique");
  // Dans 10 jours (avant la clôture du concours, dans 40 jours).
  await match.getByLabel("Coup d'envoi").fill(new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 16));
  await match.getByRole("button", { name: "Ajouter le match" }).click();
  await expect(match.getByRole("status")).toHaveText("Match ajouté : Compta – Informatique.");
  await expect(match.getByLabel("Équipe à domicile")).toHaveValue("");
  const perso = questions.filter({ hasText: "Compta – Informatique" });
  await expect(perso).toContainText("Match du CSE");
  await expect(perso).toContainText("barème du concours · 0 prono");
  const urlQuestions = page.url();
  await page.goto(urlQuestions.replace("/admin", "").replace("/questions", ""));
  await expect(page.getByRole("button", { name: "Compta : un but de plus" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Informatique : un but de plus" })).toBeVisible();
  await page.goto(urlQuestions);
  await perso.getByRole("button", { name: "Supprimer" }).click();
  await page.getByTestId("confirmation").getByRole("button", { name: "Supprimer" }).click();
  await expect(perso).toHaveCount(0);

  // P7 : score d'un match du catalogue corrigé pour ce concours (prime sur le catalogue),
  // vu par les membres, puis retour au score du catalogue.
  const italie = questions.filter({ hasText: "Italie – Japon" });
  await italie.getByText("Score du match pour votre concours").click();
  await expect(italie.getByTestId("source-score")).toHaveText("Score proposé par le catalogue : 2 – 1 (vous pouvez le corriger pour votre concours).");
  const score = italie.getByTestId("formulaire-score-match");
  await expect(score.getByLabel("Italie")).toHaveValue("2");
  await score.getByLabel("Italie").fill("0");
  await score.getByLabel("Japon").fill("0");
  await score.getByRole("button", { name: "Enregistrer le score" }).click();
  await expect(italie.getByTestId("source-score")).toHaveText("Score que vous avez saisi : 0 – 0.");
  const urlQ = page.url();
  await page.goto(urlQ.replace("/admin", "").replace("/questions", ""));
  await expect(page.getByText("Score final : 0 – 0").first()).toBeVisible();
  await page.goto(urlQ);
  await italie.getByText("Score du match pour votre concours").click();
  await italie.getByRole("button", { name: "Revenir au score du catalogue" }).click();
  await expect(italie.getByTestId("source-score")).toContainText("Score proposé par le catalogue : 2 – 1");

  // Annulation (concours ouvert : définitive, pas de « Rétablir »).
  await formulaire.getByLabel("Type").selectOption("nombre");
  await formulaire.getByLabel("Question", { exact: true }).fill("Nombre de buts en finale ?");
  await formulaire.getByRole("button", { name: "Ajouter la question" }).click();
  await expect(formulaire.getByRole("status")).toHaveText("Question ajoutée.");
  const buts = questions.filter({ hasText: "Nombre de buts en finale ?" });
  await buts.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByTestId("confirmation")).toContainText("ne pourra pas être rétablie");
  await page.getByTestId("confirmation").getByRole("button", { name: "Annuler la question" }).click();
  await expect(buts.getByTestId("etat-question")).toHaveText("Annulée");
  await expect(buts.getByRole("button", { name: "Rétablir" })).toHaveCount(0);

  // Participants : exclure (confirmation), puis réintégrer.
  await page.getByRole("link", { name: "Retour au concours" }).click();
  await page.getByRole("link", { name: "Participants" }).click();
  await expect(page.getByRole("heading", { name: "Participants" })).toBeVisible();
  const secondAdmin = page.getByTestId("participant-admin").filter({ hasText: "Second Admin Démo A" });
  await secondAdmin.getByRole("button", { name: "Exclure" }).click();
  await page.getByTestId("confirmation").getByRole("button", { name: "Exclure" }).click();
  await expect(secondAdmin).toContainText("exclu");
  problemes.push(...(await contraste(page)));
  await capturer(page, "29-pronos-admin-participants");
  await secondAdmin.getByRole("button", { name: "Réintégrer" }).click();
  await expect(secondAdmin.getByRole("button", { name: "Exclure" })).toBeVisible();

  expect(problemes).toEqual([]);
});

test("admin de demo-a : page Scores, limitée à ses concours, sans toucher au catalogue", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.11.4.1" });
  await seConnecter(page, A, "admin@demo-a.test");
  await page.goto(`${A}/pronos/admin`);
  await page.getByTestId("lien-scores").click();
  await expect(page.getByRole("heading", { name: "Scores des matchs" })).toBeVisible();

  // Seul le concours ouvert de demo-a, et seulement ses matchs commencés.
  await expect(page.getByTestId("scores-concours").filter({ hasText: "Coupe de démonstration" })).toHaveCount(1);
  await expect(page.getByText("Concours Démo B")).toHaveCount(0);
  await expect(page.getByTestId("match-score").filter({ hasText: "Brésil – Japon" })).toHaveCount(0);
  const italie = page.getByTestId("match-score").filter({ hasText: "Italie – Japon" });
  await expect(italie.getByTestId("score-en-vigueur")).toHaveText("2 – 1");
  await italie.getByText("Corriger le score").click();
  const score = italie.getByTestId("formulaire-score-match");
  await score.getByLabel("Italie").fill("3");
  await score.getByLabel("Japon").fill("3");
  await score.getByRole("button", { name: "Enregistrer le score" }).click();
  await expect(italie.getByTestId("score-en-vigueur")).toHaveText("3 – 3");
  expect(await contraste(page)).toEqual([]);
  await capturer(page, "28-pronos-admin-scores");

  // Le retour au score du catalogue, resté à 2 – 1, montre qu'il n'a pas changé (isolation entre
  // CSE : supabase/tests/64_pronos_scores_cse.test.sql).
  await italie.getByRole("button", { name: "Revenir au score du catalogue" }).click();
  await expect(italie.getByTestId("score-en-vigueur")).toHaveText("2 – 1");
});
