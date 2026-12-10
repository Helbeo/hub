// Rubrique « Vos élus » (migration 31) : l'admin renseigne le contact du CSE, ajoute deux
// élus (dont un avec photo et une fonction) et une commission présidée par l'un d'eux ; un
// membre voit la section « Votre CSE » sur l'accueil (à part des applications, jamais une
// tuile), puis la page /elus (contact, trombinoscope, commission) ; l'admin modifie puis
// retire un élu et supprime la commission. demo-b (rubrique non activée) : ni section, ni
// page. Chaque test simule sa propre IP (limite de 20 essais par heure).
import { expect, test, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const B = `http://demo-b.${ROOT_DOMAIN}`;
const n = Date.now();

/** Petite image PNG (4 × 4 px), réduite puis envoyée comme une vraie photo. */
const PHOTO = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGOwqdgCRwzEcQBB0haB1D8zvgAAAABJRU5ErkJggg==",
  "base64",
);

/** Petit PDF (contrôlé par son en-tête « %PDF- »). */
const PDF = Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n");

/** Date AAAA-MM-JJ dans N jours (heure de Paris). */
function dansJours(jours: number): string {
  const d = new Date(Date.now() + jours * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

const depuisIp = (page: Page, ip: string) => page.setExtraHTTPHeaders({ "x-forwarded-for": ip });

async function seConnecter(page: Page, origine: string, email: string) {
  await demanderConnexion(page, origine, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

test("l'admin publie les élus, une commission et le contact ; un membre les retrouve dans « Votre CSE »", async ({ page, browser }) => {
  const secretaire = `Chloé Durand ${n}`;
  const suppleant = `Marc Petit ${n}`;
  const commission = `Restauration ${n}`;
  await depuisIp(page, "10.22.0.1");
  await seConnecter(page, A, "admin@demo-a.test");

  // Contact du CSE.
  await page.goto(`${A}/admin/elus`);
  const contact = page.getByTestId("formulaire-contact");
  await contact.getByLabel("E-mail").fill("cse@demo-a.test");
  await contact.getByLabel("Local").fill("Bâtiment B, 1er étage");
  await contact.getByLabel("Permanences").fill("Le mardi de 12 h à 14 h");
  await contact.getByRole("button", { name: "Enregistrer le contact" }).click();
  await expect(page.getByTestId("contact-resultat")).toHaveText("Contact enregistré.");

  // Élu titulaire, secrétaire, avec photo et contact.
  await page.getByRole("link", { name: "Nouvel élu" }).click();
  const formulaire = page.getByTestId("formulaire-elu");
  await formulaire.getByLabel("Prénom et nom").fill(secretaire);
  await formulaire.getByLabel("Titulaire").check();
  await formulaire.getByLabel(/^Fonction/).fill("Secrétaire");
  await formulaire.getByLabel(/^Collège/).fill("Cadres");
  await formulaire.getByLabel("E-mail").fill("chloe.durand@demo-a.test");
  await formulaire.getByLabel("Téléphone").fill("06 12 34 56 78");
  await formulaire.locator('input[name="photo"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: PHOTO });
  await expect(formulaire.getByTestId("apercu-photo")).toBeVisible();
  await formulaire.getByRole("button", { name: "Ajouter l'élu" }).click();
  await page.waitForURL(`${A}/admin/elus`);
  await expect(page.getByTestId("elu-admin").filter({ hasText: secretaire })).toContainText("Secrétaire · Titulaire · Cadres");

  // Élu suppléant, sans détail.
  await page.getByRole("link", { name: "Nouvel élu" }).click();
  const second = page.getByTestId("formulaire-elu").filter({ visible: true });
  await second.getByLabel("Prénom et nom").fill(suppleant);
  await second.getByLabel("Suppléant", { exact: true }).check();
  await second.getByRole("button", { name: "Ajouter l'élu" }).click();
  await page.waitForURL(`${A}/admin/elus`);
  await expect(page.getByTestId("elu-admin").filter({ hasText: suppleant })).toBeVisible();

  // Commission présidée par la secrétaire, avec le suppléant.
  await page.getByRole("link", { name: "Nouvelle commission" }).click();
  const formCommission = page.getByTestId("formulaire-commission");
  await formCommission.getByLabel("Nom de la commission").fill(commission);
  await formCommission.getByLabel(/Son rôle/).fill("Menus de la cantine et tarifs.");
  await formCommission.getByRole("checkbox", { name: new RegExp(secretaire) }).check();
  await formCommission.getByRole("checkbox", { name: new RegExp(suppleant) }).check();
  await formCommission.getByLabel(/Présidence/).selectOption({ label: secretaire });
  await formCommission.getByRole("button", { name: "Créer la commission" }).click();
  await page.waitForURL(`${A}/admin/elus`);
  await expect(page.getByTestId("commission-admin").filter({ hasText: commission })).toContainText(`2 membres · présidence : ${secretaire}`);

  // Un membre : section « Votre CSE » sous les applications, jamais une tuile.
  const membre = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const pm = await membre.newPage();
  await depuisIp(pm, "10.22.0.2");
  await seConnecter(pm, A, "membre@demo-a.test");
  const section = pm.getByTestId("section-votre-cse");
  await expect(section.getByRole("heading", { name: "Votre CSE" })).toBeVisible();
  await expect(pm.getByTestId("nom-module")).toHaveText(["Kollex", "PRONOS", "Boîte à idées", "Sondages", "Petites annonces"]);
  const yApplications = (await pm.getByRole("heading", { name: "Vos applications" }).boundingBox())!.y;
  const yCse = (await section.getByRole("heading", { name: "Votre CSE" }).boundingBox())!.y;
  expect(yApplications).toBeLessThan(yCse);
  await capturer(pm, "21-accueil-votre-cse");

  // Page « Vos élus » : contact, trombinoscope par mandat, commission.
  await section.getByRole("link", { name: "Vos élus" }).click();
  await pm.waitForURL(`${A}/elus`);
  await expect(pm.getByRole("heading", { name: "Vos élus", level: 1 })).toBeVisible();
  const blocContact = pm.getByTestId("contact-cse");
  await expect(blocContact.getByRole("link", { name: "cse@demo-a.test" })).toHaveAttribute("href", "mailto:cse@demo-a.test");
  await expect(blocContact).toContainText("Le mardi de 12 h à 14 h");
  const titulaires = pm.getByTestId("mandat").filter({ has: pm.getByRole("heading", { name: /Titulaires/ }) });
  const carte = titulaires.getByTestId("elu").filter({ hasText: secretaire });
  await expect(carte.getByTestId("fonction-elu")).toHaveText("Secrétaire");
  await expect(carte.locator("img")).toHaveCount(1);
  await expect(carte.getByRole("link", { name: "06 12 34 56 78" })).toHaveAttribute("href", "tel:0612345678");
  await expect(carte).toContainText(`Commission : ${commission}`);
  const suppleants = pm.getByTestId("mandat").filter({ has: pm.getByRole("heading", { name: /Suppléants/ }) });
  await expect(suppleants.getByTestId("elu").filter({ hasText: suppleant })).toBeVisible();
  const carteCommission = pm.getByTestId("commission").filter({ hasText: commission });
  await expect(carteCommission).toContainText(`Présidence : ${secretaire}`);
  await expect(carteCommission).toContainText(`Avec : ${suppleant}`);
  await expect(pm.getByRole("link", { name: "Gérer les élus" })).toHaveCount(0);
  await capturer(pm, "21-page-elus");

  // Le membre n'a pas accès à l'administration.
  await pm.goto(`${A}/admin/elus`);
  await expect(pm.getByRole("heading", { name: "Élus", exact: true })).toHaveCount(0);

  // Modification puis retrait d'un élu par l'admin.
  await page.getByTestId("elu-admin").filter({ hasText: suppleant }).click();
  const modif = page.getByTestId("formulaire-elu").filter({ visible: true });
  await modif.getByLabel(/^Fonction/).fill("Trésorier");
  await modif.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(page.getByTestId("elu-resultat")).toHaveText("Élu enregistré.");
  await pm.goto(`${A}/elus`);
  await expect(pm.getByTestId("elu").filter({ hasText: suppleant }).getByTestId("fonction-elu")).toHaveText("Trésorier");

  await page.getByRole("button", { name: "Retirer l'élu" }).click();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await page.waitForURL(`${A}/admin/elus`);
  await expect(page.getByTestId("elu-admin").filter({ hasText: suppleant })).toHaveCount(0);
  await expect(page.getByTestId("commission-admin").filter({ hasText: commission })).toContainText("1 membre");

  // Suppression de la commission et de la secrétaire (les données du test ne restent pas).
  await page.getByTestId("commission-admin").filter({ hasText: commission }).click();
  await page.getByRole("button", { name: "Supprimer la commission" }).click();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await page.waitForURL(`${A}/admin/elus`);
  await expect(page.getByTestId("commission-admin").filter({ hasText: commission })).toHaveCount(0);
  await page.getByTestId("elu-admin").filter({ hasText: secretaire }).click();
  await page.getByRole("button", { name: "Retirer l'élu" }).click();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await page.waitForURL(`${A}/admin/elus`);
  await expect(page.getByTestId("elu-admin").filter({ hasText: secretaire })).toHaveCount(0);
  await pm.goto(`${A}/elus`);
  await expect(pm.getByTestId("elu").filter({ hasText: secretaire })).toHaveCount(0);
  await membre.close();
});

test("élections (migration 32) : l'admin publie une élection et une liste avec sa profession de foi, un membre les voit", async ({ page, browser }) => {
  const titre = `Élections du CSE ${n}`;
  const liste = `Liste unie ${n}`;
  await depuisIp(page, "10.22.0.5");
  await seConnecter(page, A, "admin@demo-a.test");

  await page.goto(`${A}/admin/elus`);
  await page.getByRole("link", { name: "Nouvelle élection" }).click();
  const form = page.getByTestId("formulaire-election").filter({ visible: true });
  await form.getByLabel("Titre").fill(titre);
  await form.getByLabel("Premier tour").fill(dansJours(60));
  await form.getByLabel(/Second tour/).fill(dansJours(74));
  await form.getByLabel(/Modalités/).fill("Vote électronique, de 8 h à 18 h.");
  await form.getByRole("button", { name: "Créer l'élection" }).click();
  await page.waitForURL(/\/admin\/elus\/elections\/[0-9a-f-]{36}$/);
  const pageElection = page.url();

  // Liste de candidats avec sa profession de foi.
  await page.getByRole("link", { name: "Nouvelle liste" }).click();
  const formListe = page.getByTestId("formulaire-liste").filter({ visible: true });
  await formListe.getByLabel("Nom de la liste").fill(liste);
  await formListe.getByLabel(/Collège/).fill("Cadres");
  await formListe.getByLabel("Candidats titulaires").fill("Chloé Durand, Logistique\nMarc Petit");
  await formListe.getByLabel("Candidats suppléants").fill("Léa Roux");
  await formListe.getByLabel("Profession de foi (PDF)").setInputFiles({ name: "profession.pdf", mimeType: "application/pdf", buffer: PDF });
  await formListe.getByRole("button", { name: "Ajouter la liste" }).click();
  await page.waitForURL(pageElection);
  await expect(page.getByTestId("liste-admin").filter({ hasText: liste })).toContainText("Collège Cadres · 3 candidats · profession de foi");

  // Un membre : date sur la carte de l'accueil, puis le bloc de l'élection.
  const membre = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const pm = await membre.newPage();
  await depuisIp(pm, "10.22.0.6");
  await seConnecter(pm, A, "membre@demo-a.test");
  await expect(pm.getByTestId("section-votre-cse").getByTestId("note-rubrique")).toContainText("Élections le");
  await pm.goto(`${A}/elus`);
  const bloc = pm.getByTestId("election").filter({ hasText: titre });
  await expect(bloc.getByTestId("etat-election")).toHaveText("À venir");
  await expect(bloc.getByTestId("tours-election")).toContainText("1er tour");
  await expect(bloc.getByTestId("tours-election")).toContainText("2nd tour");
  await expect(bloc).toContainText("Vote électronique, de 8 h à 18 h.");
  const carteListe = bloc.getByTestId("liste-candidats").filter({ hasText: liste });
  await expect(carteListe).toContainText("Collège Cadres");
  await expect(carteListe.getByRole("listitem")).toHaveText(["Chloé Durand (Logistique)", "Marc Petit", "Léa Roux"]);
  await expect(carteListe.getByTestId("profession-de-foi")).toHaveAttribute("href", /elus-documents/);
  await capturer(pm, "21-elections");

  // Suppression de l'élection (listes et profession de foi comprises).
  await page.getByRole("button", { name: "Supprimer l'élection" }).click();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await page.waitForURL(`${A}/admin/elus`);
  await expect(page.getByTestId("election-admin").filter({ hasText: titre })).toHaveCount(0);
  await pm.goto(`${A}/elus`);
  await expect(pm.getByTestId("election").filter({ hasText: titre })).toHaveCount(0);
  await membre.close();
});

test("demo-b (rubrique non activée) : ni section « Votre CSE », ni page /elus", async ({ page }) => {
  await depuisIp(page, "10.22.0.3");
  await seConnecter(page, B, "membre@demo-b.test");
  await expect(page.getByRole("heading", { name: "Vos applications" })).toBeVisible();
  await expect(page.getByTestId("section-votre-cse")).toHaveCount(0);
  await page.goto(`${B}/elus`);
  await expect(page.getByRole("heading", { name: "Vos élus" })).toHaveCount(0);
  await expect(page.getByTestId("elu")).toHaveCount(0);
});

test("visiteur : /elus introuvable, sans contenu de la rubrique", async ({ page }) => {
  await depuisIp(page, "10.22.0.4");
  await page.goto(`${A}/elus`);
  await expect(page.getByRole("heading", { name: "Vos élus" })).toHaveCount(0);
  await expect(page.getByTestId("section-votre-cse")).toHaveCount(0);
});
