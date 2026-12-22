// Espace de la plateforme (admin.<domaine>, migrations 22 et 23) : rattaché à aucun CSE.
// Le super-admin s'y connecte (lien + code, e-mail envoyé aux seuls super-admins), crée une
// société avec un module et son premier admin ; la société a aussitôt son adresse, sa page
// de connexion aux bons mots (« entreprise »), et le premier admin y entre comme admin.
// Ailleurs : /superadmin et /plateforme introuvables ; un compte qui n'est pas super-admin
// ne reçoit aucun e-mail sur admin.<domaine>, et n'y entre pas. Enfin, le super-admin
// supprime la société (migration 25) : elle disparaît de la liste.
// Le premier admin suit la visite guidée de l'administration (migration 24) : les admins
// du seed l'ont déjà faite (supabase/seed.sql).
// Seed local : super@hub.test (super-admin, membre d'aucun CSE), admin@demo-a.test,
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

test("super-admin : son adresse n'ouvre aucun CSE (aucun e-mail)", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.17.0.5" });
  await demanderConnexion(page, A, "super@hub.test");
  await page.waitForTimeout(1_500);
  expect(await nombreEmails("super@hub.test")).toBe(0);
});

test("super-admin : crée une société, qui s'ouvre à son premier admin", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.17.0.2" });
  await seConnecter(page, PLATEFORME, "super@hub.test");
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
  // Toutes les briques sont activées au départ, sans message à part pour Kollex ; on ne garde que PRONOS.
  const briques = page.getByRole("group", { name: "Modules" }).getByRole("switch");
  await expect(briques).toHaveCount(10);
  for (const b of await briques.all()) await expect(b).toBeChecked();
  await expect(page.getByText("À faire à part pour Kollex")).toHaveCount(0);
  await capturer(page, "17-superadmin-briques");
  for (const b of await briques.all()) await b.uncheck();
  await page.getByRole("switch", { name: "PRONOS" }).check();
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
  // E-mail de connexion envoyé au premier admin dès la création (décision du 10/12/2026),
  // avec un lien vers le sous-domaine du client (pas admin.<domaine>).
  const { lien: lienEmail } = await dernierEmail(ADMIN);
  expect(lienEmail.startsWith(`${NOUVEAU}/auth/confirmer?token_hash=`)).toBe(true);
  await capturer(page, "17-superadmin-cree");

  // Liste : la société, son module, son invitation admin en cours.
  await expect(cree.getByRole("link", { name: "Voir les clients" })).toBeVisible();
  // Chargement complet : la liste déjà visitée reste en mémoire côté navigateur (Activity).
  await page.goto(`${PLATEFORME}/`);
  const carte = page.locator(`[data-testid="client"][data-sous-domaine="${SOUS_DOMAINE}"]`);
  await expect(carte.getByTestId("type-client")).toHaveText("Société");
  // Fermée au départ ; le clic affiche les détails, un second les referme.
  const ligne = carte.getByRole("button", { name: NOM });
  await expect(ligne).toHaveAttribute("aria-expanded", "false");
  await expect(carte.getByTestId("details-client")).toHaveCount(0);
  await capturer(page, "17-superadmin-liste");
  await ligne.click();
  await expect(ligne).toHaveAttribute("aria-expanded", "true");
  await expect(carte.getByRole("switch", { checked: true })).toHaveCount(1);
  await expect(carte.getByRole("switch", { name: "PRONOS" })).toBeChecked();
  await expect(carte.getByTestId("invitation-admin")).toContainText(ADMIN);

  // La société est en ligne, avec ses mots (« entreprise »), pour un visiteur.
  const visiteur = await browser.newPage();
  await visiteur.setExtraHTTPHeaders({ "x-forwarded-for": "10.17.0.3" });
  const reponse = await visiteur.goto(NOUVEAU);
  expect(reponse!.status()).toBe(200);
  await expect(visiteur.getByText("retrouver les applications de votre entreprise")).toBeVisible();
  await visiteur.goto(`${NOUVEAU}/connexion?erreur=invitation`);
  await expect(visiteur.locator('main [role="alert"]')).toHaveText("Lien d'invitation invalide. Vérifiez le lien reçu de votre entreprise.");

  // Le premier admin entre par le lien de l'e-mail reçu : /bienvenue, admin de la société, PRONOS sur l'accueil.
  await visiteur.goto(lienEmail);
  await visiteur.getByRole("button", { name: "Me connecter" }).click();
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
  await ligne.click();
  await expect(carte.getByTestId("membres-client")).toHaveText("1 dont 1 admin");
  await expect(carte.getByTestId("email-admin")).toHaveText([ADMIN]);
  await expect(carte.getByTestId("invitation-admin")).toHaveCount(0);
  await capturer(page, "17-superadmin-details");
  // Un seul client ouvert à la fois.
  const demoA = page.locator('[data-testid="client"][data-sous-domaine="demo-a"]');
  await demoA.getByRole("button", { name: "CSE Démo A" }).click();
  // Tous ses admins ; ordre libre ici, le seed les crée au même instant.
  await expect(demoA.getByTestId("email-admin")).toHaveCount(2);
  expect((await demoA.getByTestId("email-admin").allTextContents()).sort()).toEqual(["admin2@demo-a.test", "admin@demo-a.test"].sort());
  await expect(page.getByTestId("details-client")).toHaveCount(1);
  await ligne.click();

  // Suppression (migration 25) : confirmation incorrecte refusée, puis client effacé.
  await page.goto(`${PLATEFORME}/`);
  await ligne.click();
  await carte.getByText("Supprimer le client").click();
  await carte.getByLabel(`Pour confirmer, saisissez « ${SOUS_DOMAINE} »`).fill("demo-a");
  await carte.getByRole("button", { name: "Supprimer définitivement" }).click();
  await expect(carte.getByRole("alert")).toContainText("Confirmation incorrecte");
  await carte.getByLabel(`Pour confirmer, saisissez « ${SOUS_DOMAINE} »`).fill(SOUS_DOMAINE);
  await carte.getByRole("button", { name: "Supprimer définitivement" }).click();
  await expect(page.getByTestId("client-supprime")).toContainText(`Client « ${SOUS_DOMAINE} » supprimé, avec 1 compte de salarié.`);
  await expect(carte).toHaveCount(0);
  await expect(page.locator('[data-testid="client"][data-sous-domaine="demo-a"]')).toHaveCount(1);
  // (Son adresse devient « CSE introuvable » sous une minute : cache du proxy, ORG_CACHE_TTL_MS.)

  // Déconnexion de la plateforme : retour à sa page de connexion.
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page).toHaveURL(`${PLATEFORME}/connexion`);
});

/** Visite guidée : étapes et pages, Précédent, Passer (retenu par la base), relance. */
async function visiteGuidee(p: Page) {
  // Rôle « dialog » : seules les cartes visibles (Next garde les pages déjà vues, masquées).
  const carte = p.getByTestId("visite-admin").getByRole("dialog");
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
  await expect(carte).toHaveCount(0);
  await p.evaluate(() => window.sessionStorage.clear());
  await p.goto(NOUVEAU);
  await expect(p.getByRole("heading", { name: "Vos applications" })).toBeVisible();
  await p.goto(`${NOUVEAU}/admin/invitations`);
  await expect(p.getByRole("heading", { name: "Invitations", exact: true })).toBeVisible();
  await expect(carte).toHaveCount(0);

  // « Visite guidée » la relance depuis l'administration, sur l'accueil ; Échap la ferme.
  await p.getByRole("button", { name: "Visite guidée" }).click();
  await expect(p).toHaveURL(`${NOUVEAU}/`);
  await expect(carte).toHaveAttribute("data-etape", "bienvenue");
  await p.keyboard.press("Escape");
  await expect(carte).toHaveCount(0);
}

