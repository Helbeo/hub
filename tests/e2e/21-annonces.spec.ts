// Petites annonces (migration 29) : un membre de demo-a publie une annonce avec une photo,
// partage son lien ; un collègue l'ouvre par ce lien, voit la vitrine du vendeur ; le vendeur
// la marque réservée puis vendue (elle quitte le mur, reste dans « Ma vitrine »), la modifie,
// puis la supprime. Import depuis un lien : refus d'une adresse interne, repli quand la page
// ne peut pas être lue (lien gardé, titre deviné). demo-b (module non activé) : ni tuile ni
// page, même avec un lien partagé. Chaque test simule sa propre IP (limite de 20 essais par heure).
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const B = `http://demo-b.${ROOT_DOMAIN}`;
const n = Date.now();

// Next.js garde les pages déjà visitées dans le document (masquées) : les contrôles visent la page affichée.
const fiche = (page: Page) => page.getByTestId("page-annonce").filter({ visible: true });

/** Petite image PNG (8 × 8 pixels). */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGNwODABK2IYWhIA/wJkAdfDNp0AAAAASUVORK5CYII=", "base64");

const depuisIp = (page: Page, ip: string) => page.setExtraHTTPHeaders({ "x-forwarded-for": ip });

async function seConnecter(page: Page, origine: string, email: string) {
  await demanderConnexion(page, origine, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

test("publier, partager, réserver, vendre, modifier et supprimer une annonce", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const titre = `Poussette trio ${n}`;

  // Le membre ouvre les Petites annonces depuis sa tuile et publie une annonce.
  await depuisIp(page, "10.21.0.1");
  await seConnecter(page, A, "membre@demo-a.test");
  await page.getByRole("link", { name: /Petites annonces/ }).click();
  await expect(page).toHaveURL(`${A}/annonces`);
  await expect(page.getByRole("heading", { name: "Petites annonces", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Publier une annonce" }).click();
  await expect(page).toHaveURL(`${A}/annonces/nouvelle`);

  await page.getByTestId("choisir-photos").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("photos-annonce").getByRole("img", { name: "Photo 1" })).toBeVisible();
  await page.getByLabel("Titre").fill(`  ${titre}  `);
  await page.getByLabel("Prix en euros").fill("25");
  await page.getByLabel("Catégorie").selectOption("enfants");
  await page.getByLabel("Description").fill("Très bon état.\nNacelle comprise.");
  await page.getByLabel("Lieu de remise").fill("Site de Lyon");
  await page.getByLabel("Pour me joindre").fill("Teams");
  await page.getByRole("button", { name: "Publier l'annonce" }).click();

  // Page de l'annonce : prix, photo, vendeur ; lien à partager.
  await page.waitForURL(/\/annonces\/[0-9a-f-]{36}$/);
  const adresse = page.url();
  await expect(page.getByRole("heading", { name: titre, level: 1 })).toBeVisible();
  await expect(fiche(page).getByTestId("prix-annonce")).toHaveText(/^25\s€$/);
  await expect(fiche(page).getByTestId("description-annonce")).toHaveText("Très bon état.\nNacelle comprise.");
  await expect(fiche(page).getByTestId("galerie-annonce").getByRole("img")).toHaveCount(1);
  await expect(fiche(page).getByTestId("vendeur-annonce")).toHaveText("vous");
  await page.getByRole("button", { name: "Partager l'annonce" }).click();
  await expect(fiche(page).getByTestId("lien-partage")).toHaveValue(adresse);
  await capturer(page, "50-annonce");

  // Un collègue (l'admin de demo-a) ouvre le lien partagé, puis la vitrine du vendeur.
  const collegue = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const pc = await collegue.newPage();
  await depuisIp(pc, "10.21.0.2");
  await seConnecter(pc, A, "admin@demo-a.test");
  await pc.goto(adresse);
  await expect(pc.getByRole("heading", { name: titre, level: 1 })).toBeVisible();
  await expect(pc.getByTestId("vendeur-annonce")).toHaveText("Membre Démo A");
  await expect(pc.getByRole("link", { name: "Modifier" })).toHaveCount(0);
  await expect(pc.getByRole("button", { name: "Retirer l'annonce (modération)" })).toBeVisible();
  await pc.getByTestId("vendeur-annonce").click();
  await expect(pc.getByRole("heading", { name: "La vitrine de Membre Démo A", level: 1 })).toBeVisible();
  await expect(pc.getByTestId("annonces-en-vente").getByTestId("carte-annonce").filter({ hasText: titre })).toHaveCount(1);
  await pc.goto(`${A}/annonces`);
  await expect(pc.getByTestId("mur-annonces").getByTestId("carte-annonce").filter({ hasText: titre })).toHaveCount(1);
  await capturer(pc, "51-annonces-mur");

  // Le vendeur la marque réservée : toujours sur le mur, avec la pastille.
  await page.getByRole("button", { name: "Marquer réservée" }).click();
  await expect(fiche(page).getByTestId("etat-annonce")).toHaveText("Réservée");
  await pc.reload();
  await expect(pc.getByTestId("carte-annonce").filter({ hasText: titre }).getByTestId("etat-annonce")).toHaveText("Réservée");

  // Vendue : elle quitte le mur et la vitrine publique, reste dans « Ma vitrine ».
  await page.getByRole("button", { name: "Marquer vendue" }).click();
  await expect(fiche(page).getByTestId("etat-annonce")).toHaveText("Vendue");
  await pc.reload();
  await expect(pc.getByTestId("carte-annonce").filter({ hasText: titre })).toHaveCount(0);
  await page.goto(`${A}/annonces`);
  await page.getByRole("link", { name: "Ma vitrine" }).click();
  await expect(page.getByRole("heading", { name: "Ma vitrine", level: 1 })).toBeVisible();
  await expect(page.getByTestId("annonces-vendues").getByTestId("carte-annonce").filter({ hasText: titre })).toHaveCount(1);
  await page.getByRole("button", { name: "Partager ma vitrine" }).click();
  await expect(page.getByTestId("vitrine").filter({ visible: true }).getByTestId("lien-partage")).toHaveValue(/\/annonces\/vitrine\/[0-9a-f-]{36}$/);
  await capturer(page, "52-ma-vitrine");

  // Remise en vente et modification du prix.
  await page.getByTestId("annonces-vendues").getByTestId("carte-annonce").filter({ hasText: titre }).click();
  await page.getByRole("button", { name: "Remettre en vente" }).click();
  await expect(fiche(page).getByTestId("etat-annonce")).toHaveCount(0);
  await page.getByRole("link", { name: "Modifier" }).click();
  await expect(page.getByLabel("Titre")).toHaveValue(titre);
  await expect(page.getByTestId("photos-annonce").getByRole("img")).toHaveCount(1);
  await page.getByLabel("Prix en euros").fill("20");
  await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await page.waitForURL(adresse);
  await expect(fiche(page).getByTestId("prix-annonce")).toHaveText(/^20\s€$/);

  // Le collègue ne peut pas la modifier (page introuvable).
  await pc.goto(`${adresse}/modifier`);
  await expect(pc.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  await collegue.close();

  // Suppression avec confirmation : retour à « Ma vitrine », annonce partie.
  await page.getByRole("button", { name: "Supprimer l'annonce" }).click();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await page.waitForURL(/\/annonces\/vitrine\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("carte-annonce").filter({ hasText: titre, visible: true })).toHaveCount(0);
  await page.goto(adresse);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
});

test("import depuis un lien : adresse interne refusée, repli quand la page ne peut pas être lue", async ({ page }) => {
  test.setTimeout(90_000);
  await depuisIp(page, "10.21.1.1");
  await seConnecter(page, A, "membre@demo-a.test");
  await page.goto(`${A}/annonces/nouvelle`);
  const lien = page.getByLabel("Lien de votre annonce");

  // Adresse du réseau interne : refusée avant toute connexion.
  await lien.fill("http://169.254.169.254/latest/meta-data/");
  await page.getByRole("button", { name: "Récupérer l'annonce" }).click();
  await expect(page.getByTestId("import-annonce").getByRole("alert")).toHaveText("Ce lien ne peut pas être lu. Collez le lien d'une annonce en ligne.");

  // Page impossible à lire (domaine qui n'existe pas) : le lien est gardé, le titre deviné.
  await lien.fill("https://annonce.invalid/items/4321987-veste-en-jean-levis");
  await page.getByRole("button", { name: "Récupérer l'annonce" }).click();
  await expect(page.getByTestId("message-import")).toContainText("n'a pas laissé lire l'annonce automatiquement");
  await expect(page.getByLabel("Titre")).toHaveValue("Veste en jean levis");
  await expect(page.getByLabel("Lien de l'annonce d'origine")).toHaveValue("https://annonce.invalid/items/4321987-veste-en-jean-levis");
  await capturer(page, "53-annonce-import-repli");
});

test("demo-b (module non activé) : ni tuile ni page Petites annonces, même par un lien partagé", async ({ page }) => {
  await depuisIp(page, "10.21.2.1");
  await seConnecter(page, B, "admin@demo-b.test");
  await expect(page.getByTestId("tuile-module")).toHaveCount(0);
  await page.goto(`${B}/annonces`);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  await page.goto(`${B}/annonces/nouvelle`);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  await page.goto(`${B}/annonces/00000000-0000-4000-8000-000000000000`);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
});
