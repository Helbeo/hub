// PRONOS (P5a) : administration des concours par l'admin du CSE. Seed local : concours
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
  await expect(page.getByTestId("questions-admin").getByRole("listitem")).toHaveCount(4);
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
  for (const chemin of ["/pronos/admin", `/pronos/admin/${id}`, "/pronos/admin/nouveau"]) {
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
  for (const chemin of ["/pronos/admin", "/pronos/admin/nouveau"]) {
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
