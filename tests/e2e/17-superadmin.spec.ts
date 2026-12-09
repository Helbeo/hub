// Espace de la plateforme (admin.<domaine>, migrations 22 et 23) : rattaché à aucun CSE.
// Le super-admin s'y connecte (lien + code, e-mail envoyé aux seuls super-admins), crée une
// société avec un module et son premier admin ; la société a aussitôt son adresse, sa page
// de connexion aux bons mots (« entreprise »), et le premier admin y entre comme admin.
// Ailleurs : /superadmin et /plateforme introuvables ; un compte qui n'est pas super-admin
// ne reçoit aucun e-mail sur admin.<domaine>, et n'y entre pas.
// Le premier admin suit la visite guidée de l'administration (migration 24) : les admins
// du seed l'ont déjà faite (supabase/seed.sql).
// Seed local : super@demo-a.test (admin de demo-a et super-admin), admin@demo-a.test,
// membre@demo-a.test. Le sous-domaine est unique à chaque exécution.
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail, nombreEmails } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const PLATEFORME = `http://admin.${ROOT_DOMAIN}`;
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

test("sur un CSE : ni /superadmin ni /plateforme, pas de lien « Clients » pour un admin", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.17.0.1" });
  for (const chemin of ["/superadmin", "/plateforme", "/plateforme/nouveau"]) {
    for (const origine of [A, PLATEFORME]) {
      if (origine === PLATEFORME && chemin === "/superadmin") continue;
      expect((await page.goto(`${origine}${chemin}`))!.status(), `${origine}${chemin}`).toBe(404);
    }
  }
  await seConnecter(page, A, "admin@demo-a.test");
  await expect(page.getByRole("link", { name: "Clients" })).toHaveCount(0);
  // La session du CSE ne vaut pas sur admin.<domaine> (cookie limité au sous-domaine).
  await page.goto(`${PLATEFORME}/nouveau`);
  await expect(page).toHaveURL(`${PLATEFORME}/connexion`);
});

test("admin.<domaine> : un compte qui n'est pas super-admin ne reçoit rien", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.17.0.4" });
  for (const email of ["membre@demo-a.test", "admin@demo-a.test", `inconnu-${n}@exemple.test`]) {
    await demanderConnexion(page, PLATEFORME, email);
    await page.waitForTimeout(1_500);
    expect(await nombreEmails(email), email).toBe(0);
  }
});

test("super-admin : crée une société, qui s'ouvre à son premier admin", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.17.0.2" });
  // Depuis l'accueil de son CSE, le lien « Clients » mène à admin.<domaine>, où il se connecte.
  await seConnecter(page, A, "super@demo-a.test");
  await expect(page.getByRole("link", { name: "Clients" })).toHaveAttribute("href", `${PLATEFORME}/`);
  await seConnecter(page, PLATEFORME, "super@demo-a.test");
  await expect(page).toHaveURL(`${PLATEFORME}/`);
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
  await page.goto(`${PLATEFORME}/`);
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

  // Visite guidée de l'administration (migration 24), à la première connexion du premier
  // admin : accueil (bouton « Administration »), puis chaque menu sur sa page.
  await visiteGuidee(visiteur);
  await visiteur.close();

  // Côté super-admin : 1 membre, dont 1 admin ; plus d'invitation en cours.
  await page.reload();
  await expect(carte.getByTestId("membres-client")).toHaveText("1 dont 1 admin");
  await expect(carte.getByTestId("invitation-admin")).toHaveText("Le client a son admin.");

  // Déconnexion de la plateforme : retour à sa page de connexion.
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page).toHaveURL(`${PLATEFORME}/connexion`);
});

/** Visite guidée : étapes et pages, Précédent, Passer (retenu par la base), relance. */
async function visiteGuidee(p: Page) {
  const visite = p.getByTestId("visite-admin");
  const carte = visite.getByRole("dialog");
  await expect(carte).toHaveAttribute("data-etape", "bienvenue");
  await expect(carte.getByRole("heading", { name: "Bienvenue dans votre espace admin" })).toBeVisible();
  await expect(carte).toContainText("de l'entreprise");
  await expect(carte).toContainText("1 / 7");
  await capturer(p, "18-visite-accueil");
  await carte.getByRole("button", { name: "Commencer" }).click();
  await expect(p).toHaveURL(`${NOUVEAU}/admin/invitations`);
  await expect(carte).toHaveAttribute("data-etape", "invitations");
  await capturer(p, "18-visite-invitations");

  const suite: [string, string][] = [
    ["membres", "/admin/membres"],
    ["message", "/admin/annonce"],
    ["evenements", "/admin/evenements"],
    ["pronos", "/admin/evenements"],
    ["fin", "/admin/evenements"],
  ];
  for (const [etape, chemin] of suite) {
    await carte.getByRole("button", { name: "Suivant" }).click();
    await expect(carte).toHaveAttribute("data-etape", etape);
    await expect(p).toHaveURL(`${NOUVEAU}${chemin}`);
  }
  await expect(carte.getByRole("button", { name: "Terminer" })).toBeVisible();
  await carte.getByRole("button", { name: "Précédent" }).click();
  await expect(carte).toHaveAttribute("data-etape", "pronos");
  await p.setViewportSize({ width: 390, height: 844 });
  await capturer(p, "18-visite-mobile");
  await p.setViewportSize({ width: 1280, height: 720 });

  // Passer : la base le retient. Même dans un onglet neuf (rien de gardé), plus de visite.
  await Promise.all([
    p.waitForResponse((r) => r.request().method() === "POST" && r.ok()),
    carte.getByRole("button", { name: "Passer la visite" }).click(),
  ]);
  await expect(visite, await etatVisite(p)).toHaveCount(0);
  await p.evaluate(() => window.sessionStorage.clear());
  await p.goto(NOUVEAU);
  await expect(p.getByRole("heading", { name: "Vos applications" })).toBeVisible();
  await p.goto(`${NOUVEAU}/admin/invitations`);
  await expect(p.getByRole("heading", { name: "Invitations", exact: true })).toBeVisible();
  await expect(visite).toHaveCount(0);

  // « Visite guidée » la relance depuis l'administration, sur l'accueil ; Échap la ferme.
  await p.getByRole("button", { name: "Visite guidée" }).click();
  await expect(p).toHaveURL(`${NOUVEAU}/`);
  await expect(carte).toHaveAttribute("data-etape", "bienvenue");
  await p.keyboard.press("Escape");
  await expect(visite).toHaveCount(0);
}

/** Diagnostic en cas d'échec : adresse, étape affichée et valeur gardée dans l'onglet. */
async function etatVisite(p: Page) {
  await p.waitForTimeout(500);
  const etapes = await p.getByTestId("visite-admin").getByRole("dialog").evaluateAll((els) => els.map((e) => e.getAttribute("data-etape")));
  const garde = await p.evaluate(() => window.sessionStorage.getItem("hub-visite-admin"));
  return `visite après « Passer » : ${p.url()} étapes ${JSON.stringify(etapes)} gardé ${garde}`;
}
