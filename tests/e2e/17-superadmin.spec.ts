// Espace super-admin (migration 22) : le super-admin crée une société, avec un module et
// son premier admin ; la société a aussitôt son adresse, sa page de connexion aux bons
// mots (« entreprise »), et le premier admin y entre comme admin. Réservé aux
// super-admins : membre et admin de CSE → « introuvable ».
// Seed local : super@demo-a.test (admin de demo-a et super-admin), admin@demo-a.test,
// membre@demo-a.test. Le sous-domaine est unique à chaque exécution.
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const n = Date.now().toString(36);
const SOUS_DOMAINE = `e2e-${n}`;
const NOUVEAU = `http://${SOUS_DOMAINE}.${ROOT_DOMAIN}`;
const NOM = `Atelier ${n}`;
const ADMIN = `patron-${n}@atelier-e2e.test`;

async function seConnecter(page: Page, origine: string, email: string) {
  await demanderConnexion(page, origine, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

test("membre et admin de CSE : /superadmin introuvable, pas de lien « Clients »", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.17.0.1" });
  for (const email of ["membre@demo-a.test", "admin@demo-a.test"]) {
    await seConnecter(page, A, email);
    await expect(page.getByRole("link", { name: "Clients" })).toHaveCount(0);
    for (const chemin of ["/superadmin", "/superadmin/nouveau"]) {
      await page.goto(`${A}${chemin}`);
      await expect(page.getByRole("heading", { name: "Nouveau client" }), `${email} ${chemin}`).toHaveCount(0);
      await expect(page.getByTestId("client")).toHaveCount(0);
    }
    await page.context().clearCookies();
  }
});

test("super-admin : crée une société, qui s'ouvre à son premier admin", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.17.0.2" });
  await seConnecter(page, A, "super@demo-a.test");

  // Accueil → « Clients » : les CSE de démo sont listés.
  await page.getByRole("link", { name: "Clients" }).click();
  await expect(page).toHaveURL(`${A}/superadmin`);
  await expect(page.locator('[data-testid="client"][data-sous-domaine="demo-a"]')).toContainText("CSE Démo A");
  await expect(page.locator('[data-testid="client"][data-sous-domaine="demo-b"]')).toContainText("CSE Démo B");

  // Nouveau client : société, sous-domaine proposé d'après le nom puis corrigé, PRONOS.
  await page.getByRole("link", { name: "Nouveau client" }).first().click();
  await page.getByLabel("Société").check();
  await page.getByLabel("Nom affiché").fill(NOM);
  await expect(page.getByLabel("Sous-domaine")).toHaveValue(`atelier-${n}`);
  await page.getByLabel("Sous-domaine").fill(SOUS_DOMAINE);
  // Rôle précis : l'accueil, gardé caché par Next.js (Activity), a aussi un lien « PRONOS ».
  await page.getByRole("checkbox", { name: "PRONOS" }).check();
  await page.getByLabel("Adresse e-mail du premier admin").fill(ADMIN);

  // Refus lisible (domaine grand public), les champs restent remplis.
  await page.getByLabel("Domaines e-mail autorisés (facultatif)").fill("gmail.com");
  await page.getByRole("button", { name: "Créer la société" }).click();
  await expect(page.locator('main [role="alert"]')).toContainText("gmail.com est un domaine grand public");
  await expect(page.getByLabel("Adresse e-mail du premier admin")).toHaveValue(ADMIN);
  await page.getByLabel("Domaines e-mail autorisés (facultatif)").fill("");
  await capturer(page, "17-superadmin-nouveau");
  await page.getByRole("button", { name: "Créer la société" }).click();

  const cree = page.getByTestId("client-cree");
  await expect(cree).toContainText(`Société « ${NOM} » créée`);
  await expect(cree.getByTestId("lien")).toHaveText(`${NOUVEAU}/connexion`);
  await expect(cree.getByTestId("message-admin")).toContainText(ADMIN);
  await capturer(page, "17-superadmin-cree");

  // Liste : la société, son module, son invitation admin en cours.
  await expect(cree.getByRole("link", { name: "Voir les clients" })).toBeVisible();
  // Chargement complet : la liste déjà visitée reste en mémoire côté navigateur (Activity).
  await page.goto(`${A}/superadmin`);
  const carte = page.locator(`[data-testid="client"][data-sous-domaine="${SOUS_DOMAINE}"]`);
  await expect(carte.getByTestId("type-client")).toHaveText("Société");
  await expect(carte.getByTestId("modules-client")).toHaveText("PRONOS");
  await expect(carte.getByTestId("invitation-admin")).toContainText(ADMIN);

  // La société est en ligne, avec ses mots (« entreprise »), pour un visiteur.
  const visiteur = await browser.newPage();
  await visiteur.setExtraHTTPHeaders({ "x-forwarded-for": "10.17.0.3" });
  const reponse = await visiteur.goto(NOUVEAU);
  expect(reponse!.status()).toBe(200);
  await expect(visiteur.getByText("retrouver les applications de votre entreprise")).toBeVisible();
  await visiteur.goto(`${NOUVEAU}/connexion?erreur=invitation`);
  await expect(visiteur.locator('main [role="alert"]')).toHaveText("Lien d'invitation invalide. Vérifiez le lien reçu de votre entreprise.");

  // Le premier admin entre : code reçu, /bienvenue, admin de la société, PRONOS sur l'accueil.
  await seConnecter(visiteur, NOUVEAU, ADMIN);
  await expect(visiteur).toHaveURL(`${NOUVEAU}/bienvenue`);
  await expect(visiteur.getByText("puis rejoignez votre entreprise")).toBeVisible();
  await visiteur.getByRole("button", { name: `Rejoindre ${NOM}` }).click();
  await expect(visiteur.getByTestId("connecte")).toContainText("(admin)");
  await expect(visiteur.getByRole("link", { name: "Administration" })).toBeVisible();
  await expect(visiteur.getByTestId("nom-module")).toHaveText(["PRONOS"]);
  await expect(visiteur.getByRole("link", { name: "Clients" })).toHaveCount(0);
  await visiteur.close();

  // Côté super-admin : 1 membre, dont 1 admin ; plus d'invitation en cours.
  await page.reload();
  await expect(carte.getByTestId("membres-client")).toHaveText("1 dont 1 admin");
  await expect(carte.getByTestId("invitation-admin")).toHaveText("Le client a son admin.");
});
