// Codes collectifs, affiche QR et retrait d'un membre (T5d), avec Mailpit.
// Chaque test simule ses propres IP (limite de 20 essais par heure : voir 04-adhesion).
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail } from "./mailpit";

const B = `http://demo-b.${ROOT_DOMAIN}`;
const n = Date.now();

const depuisIp = (page: Page, ip: string) => page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
const connecte = (page: Page) => page.getByTestId("connecte");

async function seConnecter(page: Page, origine: string, email: string) {
  await demanderConnexion(page, origine, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

async function autrePersonne(browser: Browser, ip: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const page = await context.newPage();
  await depuisIp(page, ip);
  return { context, page };
}

/** L'admin de demo-b crée un code collectif ; renvoie le code et le lien. */
async function creerCollectif(page: Page) {
  await page.goto(`${B}/admin/invitations`);
  await page.getByLabel("Code collectif (affichage)").check();
  await expect(page.getByTestId("avertissement-collectif")).toHaveText(
    "Toute personne qui voit ce code pourra rejoindre votre CSE. Limitez le nombre d'utilisations et la durée, et surveillez la liste des membres qui l'ont utilisé.",
  );
  await expect(page.getByLabel("Nombre maximal d'utilisations")).toHaveValue("200");
  await expect(page.getByLabel("Adresse e-mail (facultatif)")).toHaveCount(0);
  await page.getByRole("button", { name: "Créer le code collectif" }).click();
  const bloc = page.getByTestId("invitation-creee");
  await expect(bloc).toContainText("Code collectif créé (200 utilisations).");
  const code = (await bloc.getByTestId("code-cree").textContent())!.trim();
  return { code, lien: `${B}/rejoindre?code=${code}` };
}

/** Une recrue ouvre le lien du code, se connecte et rejoint demo-b sous ce nom. */
async function rejoindre(page: Page, lien: string, email: string, nom: string) {
  await page.goto(lien);
  await seConnecter(page, B, email);
  await expect(page).toHaveURL(`${B}/bienvenue`);
  await page.getByLabel("Nom affiché").fill(nom);
  await page.getByRole("button", { name: "Rejoindre CSE Démo B" }).click();
  await expect(connecte(page)).toHaveText(`Connecté : ${nom} (membre)`);
}

const ligne = (page: Page, code: string) => page.getByTestId("invitation").filter({ has: page.getByTestId("code").getByText(code, { exact: true }) });

test("code collectif : affiche QR, 2 adhésions, compteur « 2 / 200 », membres qui l'ont utilisé", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await depuisIp(page, "10.7.0.1");
  await seConnecter(page, B, "admin@demo-b.test");
  const { code, lien } = await creerCollectif(page);
  await expect(ligne(page, code)).toHaveAttribute("data-type", "collectif");
  await expect(ligne(page, code).getByTestId("compteur")).toHaveText("0 / 200 utilisations");

  // Affiche : nom du CSE, QR (SVG), code en clair, 3 étapes, expiration, « Imprimer ».
  await page.getByTestId("invitation-creee").getByRole("link", { name: "Ouvrir l'affiche à imprimer" }).click();
  await expect(page).toHaveURL(/\/admin\/invitations\/[0-9a-f-]{36}\/affiche$/);
  const affiche = page.getByTestId("affiche");
  await expect(affiche.getByRole("heading", { name: "CSE Démo B" })).toBeVisible();
  await expect(affiche.getByTestId("qr")).toHaveAttribute("aria-label", `QR code : ${lien}`);
  expect(await affiche.locator("[data-testid=qr] path").getAttribute("d")).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/);
  await expect(affiche.getByTestId("code-affiche")).toHaveText(code);
  await expect(affiche).toContainText("Scannez le QR code");
  await expect(affiche).toContainText("Saisissez votre adresse e-mail, personnelle ou professionnelle.");
  await expect(affiche).toContainText("Entrez le code reçu par e-mail");
  await expect(affiche.getByTestId("expiration")).toContainText("Valable jusqu'au ");
  await expect(page.getByRole("button", { name: "Imprimer" })).toBeVisible();
  // À l'impression : l'affiche seule (ni en-tête de l'admin, ni bouton).
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Imprimer" })).toBeHidden();
  await expect(page.getByRole("banner")).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await capturer(page, "10-affiche-qr");

  // Deux salariés sans adresse professionnelle rejoignent avec le même code.
  for (const [i, nom] of [`Opérateur Un ${n}`, `Opératrice Deux ${n}`].entries()) {
    const p = await autrePersonne(browser, `10.7.0.${i + 2}`);
    await rejoindre(p.page, lien, `terrain-${i}-${n}@perso.test`, nom);
    await p.context.close();
  }

  await page.goto(`${B}/admin/invitations`);
  await expect(ligne(page, code).getByTestId("compteur")).toHaveText("2 / 200 utilisations");
  await expect(ligne(page, code)).toHaveAttribute("data-statut", "active");
  const membres = ligne(page, code).getByTestId("membres-code");
  await membres.locator("summary").click();
  await expect(membres).toContainText("Membres qui l'ont utilisé (2)");
  await expect(membres).toContainText(`Opérateur Un ${n}`);
  await expect(membres).toContainText(`Opératrice Deux ${n}`);
});

test("retrait : l'admin retire un membre (et révoque son code), qui retombe « sans CSE » et ne peut pas revenir", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await depuisIp(page, "10.7.0.10");
  await seConnecter(page, B, "admin@demo-b.test");
  const { code, lien } = await creerCollectif(page);

  const recrue = await autrePersonne(browser, "10.7.0.11");
  const nom = `Intérimaire ${n}`;
  await rejoindre(recrue.page, lien, `interim-${n}@perso.test`, nom);

  await page.getByRole("link", { name: "Membres" }).click();
  await expect(page).toHaveURL(`${B}/admin/membres`);
  const membre = page.getByTestId("membre").filter({ hasText: nom });
  await expect(membre).toContainText(`membre · depuis le`);
  await expect(membre).toContainText(`code ${code}`);
  // Pas de « Retirer » pour soi-même.
  await expect(page.getByTestId("membre").filter({ hasText: "Admin Démo B" }).getByRole("button")).toHaveCount(0);

  await membre.getByRole("button", { name: "Retirer du CSE" }).click();
  const dialogue = page.getByRole("alertdialog");
  await expect(dialogue).toContainText(`Retirer ${nom} du CSE ?`);
  const caseRevoquer = dialogue.getByLabel(`Révoquer aussi le code ${code.slice(0, 4)}-… (il faudra réimprimer l'affiche)`);
  await expect(caseRevoquer).not.toBeChecked();
  await caseRevoquer.check();
  await capturer(page, "11-admin-membres");
  await dialogue.getByRole("button", { name: "Retirer", exact: true }).click();
  await expect(dialogue).toHaveCount(0);
  await expect(page.getByTestId("membre").filter({ hasText: nom })).toHaveCount(0);

  // Le code est révoqué ; il reste « 1 / 200 » (la place reste prise).
  await page.goto(`${B}/admin/invitations`);
  const revoque = page.getByTestId("invitation").filter({ has: page.getByTestId("code").getByText(`${code.slice(0, 4)}-…`) }).filter({ hasText: "Révoquée" });
  await expect(revoque.getByTestId("compteur")).toHaveText("1 / 200 utilisations");
  await revoque.getByTestId("membres-code").locator("summary").click();
  await expect(revoque.getByTestId("membres-code")).toContainText("ancien membre");

  // Le membre retiré, à sa prochaine visite : « sans CSE » → /bienvenue ; son retour est refusé.
  await recrue.page.goto(`${B}/`);
  await expect(recrue.page).toHaveURL(`${B}/bienvenue`);
  await recrue.page.getByRole("button", { name: "Rejoindre CSE Démo B" }).click();
  await expect(recrue.page.locator('main [role="alert"]')).toHaveText(
    "Votre adresse ne permet pas de rejoindre ce CSE. Demandez un code d'invitation à votre CSE.",
  );
  await recrue.context.close();
});
