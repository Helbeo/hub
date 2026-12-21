// Admin de demo-a : chaque page n'affiche que demo-a (RLS, et lectures filtrées sur l'org_id
// du CSE résolu : tests/unit/lectures-cse.test.ts). Un super-admin n'est membre d'aucun CSE
// (migration 42) : voir 17-superadmin.spec.ts. Seed local : admin2@demo-a.test.
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;

// Données de demo-b dans le seed : noms, codes, adresses, domaine, nom du CSE.
const TEXTES_DEMO_B = ["Démo B", "demo-b", "DEMB-", "invite@exterieur.test", "#16a34a"];

async function seConnecter(page: Page, origine: string, email: string) {
  await demanderConnexion(page, origine, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

/** Charge la page et vérifie que son HTML (contenu caché compris) ne contient rien de demo-b. */
async function sansDemoB(page: Page, chemin: string) {
  const reponse = await page.goto(`${A}${chemin}`);
  expect(reponse!.status(), chemin).toBe(200);
  const html = await reponse!.text();
  for (const t of TEXTES_DEMO_B) expect(html, `${chemin} : « ${t} » ne doit pas apparaître`).not.toContain(t);
  return html;
}

test("admin de demo-a : accueil, invitations, membres et PRONOS ne montrent que demo-a", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.9.0.1" });
  await seConnecter(page, A, "admin2@demo-a.test");

  // Accueil : nom, rôle, les tuiles de demo-a seulement (Kollex, PRONOS, Boîte à idées, Sondages, Petites annonces), lien d'administration.
  await sansDemoB(page, "/");
  await expect(page.getByTestId("connecte")).toHaveText("Connecté : Second Admin Démo A (admin)");
  await expect(page.getByTestId("nom-module")).toHaveText(["Kollex", "PRONOS", "Boîte à idées", "Sondages", "Petites annonces"]);
  await expect(page.getByRole("link", { name: "Administration" })).toBeVisible();

  // Invitations : la liste de demo-a seulement (demo-b a 3 invitations dans le seed).
  await sansDemoB(page, "/admin/invitations");
  await expect(page.getByTestId("nom-cse")).toHaveText("CSE Démo A");
  await expect(page.getByTestId("domaines")).toContainText("@demo-a.test");

  // Membres : ceux de demo-a seulement.
  await sansDemoB(page, "/admin/membres");
  const membres = page.getByTestId("membre");
  await expect(membres.filter({ hasText: "Second Admin Démo A" })).toHaveCount(1);
  await expect(membres.filter({ hasText: "Membre Démo A" })).toHaveCount(1);
  await expect(membres.filter({ hasText: "Admin Démo B" })).toHaveCount(0);

  // PRONOS : page du module, au nom de demo-a.
  await sansDemoB(page, "/pronos");
  await expect(page.getByRole("heading", { name: "PRONOS", exact: true })).toBeVisible();
  await expect(page.getByRole("main").getByTestId("nom-cse")).toHaveText("CSE Démo A");
  // Seed : un concours sur chaque CSE ; seul celui de demo-a s'affiche (« Concours Démo B » exclu par sansDemoB).
  await expect(page.getByTestId("concours")).toHaveCount(1);
  await expect(page.getByTestId("concours")).toContainText("Coupe de démonstration");
});
