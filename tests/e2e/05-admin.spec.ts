// Administration des invitations (T5c), avec la boîte Mailpit de la base locale.
// Chaque test simule sa propre IP (limite de 20 essais par heure : voir 04-adhesion).
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail, nombreEmails } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const B = `http://demo-b.${ROOT_DOMAIN}`;
const n = Date.now();

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const depuisIp = (page: Page, ip: string) => page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
const connecte = (page: Page) => page.getByTestId("connecte");

/** Connexion complète (e-mail puis code à 6 chiffres). */
async function seConnecter(page: Page, origine: string, email: string) {
  await demanderConnexion(page, origine, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  // Connexion terminée (cookies de session posés) : on a quitté /connexion.
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

/** Nouvelle page dans un navigateur séparé (autre personne). */
async function autrePersonne(browser: Browser, ip: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const page = await context.newPage();
  await depuisIp(page, ip);
  return { context, page };
}

/** Crée une invitation depuis /admin/invitations ; renvoie le bloc « Invitation créée ». */
async function creer(page: Page, email = "") {
  await page.getByLabel("Adresse e-mail (facultatif)").fill(email);
  await page.getByRole("button", { name: "Créer l'invitation" }).click();
  const bloc = page.getByTestId("invitation-creee");
  await expect(bloc).toBeVisible();
  return bloc;
}

const ligne = (page: Page, texte: string) => page.getByTestId("invitation").filter({ hasText: texte });

test("code : l'admin crée et copie le lien, une recrue rejoint, statut « utilisée par … »", async ({ page, browser }) => {
  await depuisIp(page, "10.6.0.1");
  await seConnecter(page, B, "admin@demo-b.test");
  await expect(connecte(page)).toContainText("(admin)");
  await page.getByRole("link", { name: "Administration" }).click();
  await expect(page).toHaveURL(`${B}/admin/invitations`);
  await expect(page.getByTestId("domaines")).toHaveText("Les adresses @demo-b.test peuvent rejoindre sans invitation.");
  // Expiration proposée : dans 30 jours ; au plus dans 90.
  const champ = page.getByLabel("Expire le");
  const jour = (d: number) => new Date(Date.now() + d * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
  await expect(champ).toHaveValue(jour(30));
  await expect(champ).toHaveAttribute("max", jour(90));

  const bloc = await creer(page);
  const code = (await bloc.getByTestId("code-cree").textContent())!.trim();
  expect(code).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  const lien = `${B}/rejoindre?code=${code}`;
  await expect(bloc.getByTestId("lien")).toHaveText(lien);
  await bloc.getByRole("button", { name: "Copier" }).click();
  await expect(bloc.getByRole("button", { name: "Copié" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(lien);
  await expect(ligne(page, code)).toHaveAttribute("data-statut", "active");
  await expect(ligne(page, code)).toContainText("Créée par Admin Démo B");
  await capturer(page, "08-admin-invitations");

  // Une recrue (autre navigateur) ouvre le lien copié et rejoint demo-b.
  const recrue = await autrePersonne(browser, "10.6.0.2");
  await recrue.page.goto(lien);
  await seConnecter(recrue.page, B, `recrue-code-${n}@exterieur.test`);
  await expect(recrue.page).toHaveURL(`${B}/bienvenue`);
  await recrue.page.getByLabel("Nom affiché").fill(`Recrue Code ${n}`);
  await recrue.page.getByRole("button", { name: "Rejoindre CSE Démo B" }).click();
  await expect(connecte(recrue.page)).toHaveText(`Connecté : Recrue Code ${n} (membre)`);
  await recrue.context.close();

  await page.reload();
  const utilisee = ligne(page, `Utilisée par Recrue Code ${n}`);
  await expect(utilisee).toHaveAttribute("data-statut", "utilisee");
  // Code tronqué une fois utilisé ; plus de lien ni de bouton.
  await expect(utilisee.getByTestId("code")).toHaveText(`${code.slice(0, 4)}-…`);
  await expect(page.getByText(code, { exact: true })).toHaveCount(0);
  await expect(utilisee.getByRole("button")).toHaveCount(0);
});

test("révocation : confirmation, puis le lien ne permet plus d'adhérer (même message, aucun e-mail)", async ({ page, browser }) => {
  await depuisIp(page, "10.6.0.3");
  await seConnecter(page, B, "admin@demo-b.test");
  await page.goto(`${B}/admin/invitations`);
  const code = (await (await creer(page)).getByTestId("code-cree").textContent())!.trim();

  // Annuler ne change rien.
  await ligne(page, code).getByRole("button", { name: "Révoquer" }).click();
  const dialogue = page.getByRole("alertdialog");
  await expect(dialogue).toContainText(`Révoquer l'invitation ${code} ?`);
  await dialogue.getByRole("button", { name: "Annuler" }).click();
  await expect(dialogue).toHaveCount(0);
  await expect(ligne(page, code)).toHaveAttribute("data-statut", "active");

  await ligne(page, code).getByRole("button", { name: "Révoquer" }).click();
  await expect(dialogue).toBeVisible();
  await capturer(page, "09-admin-revocation");
  await dialogue.getByRole("button", { name: "Confirmer la révocation" }).click();
  await expect(dialogue).toHaveCount(0);
  const revoquee = page.getByTestId("invitation").filter({ has: page.getByTestId("code").getByText(`${code.slice(0, 4)}-…`) }).filter({ hasText: "Révoquée" });
  await expect(revoquee.first()).toHaveAttribute("data-statut", "revoquee");
  await expect(page.getByTestId("invitations").getByText(code, { exact: true })).toHaveCount(0);

  // Le lien révoqué : même parcours, même message neutre, aucun e-mail, aucun compte.
  const visiteur = await autrePersonne(browser, "10.6.0.4");
  await visiteur.page.goto(`${B}/rejoindre?code=${code}`);
  await expect(visiteur.page).toHaveURL(`${B}/connexion`);
  const email = `revoque-${n}@exterieur.test`;
  await demanderConnexion(visiteur.page, B, email);
  await visiteur.page.waitForTimeout(2_000);
  expect(await nombreEmails(email)).toBe(0);
  await visiteur.context.close();
});

test("invitation nominative : créée par l'admin, puis utilisée par la personne", async ({ page, browser }) => {
  await depuisIp(page, "10.6.0.5");
  await seConnecter(page, B, "admin@demo-b.test");
  await page.goto(`${B}/admin/invitations`);
  const email = `nominatif-${n}@exterieur.test`;

  // Adresse acceptée par le navigateur mais refusée par la base : son message, rien de créé.
  await page.getByLabel("Adresse e-mail (facultatif)").fill("pas@valide");
  await page.getByRole("button", { name: "Créer l'invitation" }).click();
  await expect(page.locator('main [role="alert"]')).toHaveText("Adresse e-mail invalide.");

  const bloc = await creer(page, email.toUpperCase());
  await expect(bloc).toContainText(`Invitation créée pour ${email}`);
  await expect(bloc).toContainText("Un e-mail de connexion (lien et code, valables 15 minutes) lui est envoyé");
  await expect(bloc.getByTestId("lien")).toHaveText(`${B}/connexion`);
  await expect(ligne(page, email)).toHaveAttribute("data-statut", "active");
  await expect(ligne(page, email)).toContainText("Nominative");

  // E-mail envoyé dès la création (décision du 10/12/2026) : son lien mène au CSE et connecte.
  const { lien, sujet } = await dernierEmail(email);
  expect(sujet).toBe("Votre lien de connexion");
  expect(lien.startsWith(`${B}/auth/confirmer?token_hash=`)).toBe(true);
  const invite = await autrePersonne(browser, "10.6.0.6");
  await invite.page.goto(lien);
  await invite.page.getByRole("button", { name: "Me connecter" }).click();
  await expect(invite.page).toHaveURL(`${B}/bienvenue`);
  await invite.page.getByLabel("Nom affiché").fill(`Invité Nominatif ${n}`);
  await invite.page.getByRole("button", { name: "Rejoindre CSE Démo B" }).click();
  await expect(connecte(invite.page)).toHaveText(`Connecté : Invité Nominatif ${n} (membre)`);
  await invite.context.close();

  await page.reload();
  await expect(ligne(page, email)).toHaveAttribute("data-statut", "utilisee");
  await expect(ligne(page, email)).toContainText(`Utilisée par Invité Nominatif ${n}`);
});

test("refus : visiteur, membre, compte sans CSE, admin d'un autre CSE → « introuvable », noindex, aucun contenu admin", async ({ page, browser }) => {
  test.setTimeout(120_000);
  // Témoin : l'admin de demo-a voit la page, avec un code actif.
  await depuisIp(page, "10.6.0.7");
  await seConnecter(page, A, "admin@demo-a.test");
  await page.goto(`${A}/admin/invitations`);
  const code = (await (await creer(page)).getByTestId("code-cree").textContent())!.trim();
  const temoin = await (await page.goto(`${A}/admin/invitations`))!.text();
  // Textes de l'espace admin (titres, code, noms, domaines) : présents pour l'admin…
  const textesAdmin = ["Invitations du CSE", "Nouvelle invitation", "Administration", code, "Admin Démo A", "@demo-a.test"];
  for (const t of textesAdmin) expect(temoin, `témoin : ${t}`).toContain(t);

  const cas: { nom: string; preparer: (p: Page, c: BrowserContext) => Promise<void> }[] = [
    { nom: "visiteur", preparer: async () => {} },
    { nom: "membre", preparer: async (p) => seConnecter(p, A, "membre@demo-a.test") },
    { nom: "compte sans CSE", preparer: async (p) => seConnecter(p, A, `sans-cse-${n}@demo-a.test`) },
    {
      // Un admin de demo-b ne peut pas garder de session sur demo-a (déconnecté sur place) :
      // ses cookies de session de demo-b sont recopiés vers demo-a.
      nom: "admin d'un autre CSE",
      preparer: async (p, c) => {
        await seConnecter(p, B, "admin@demo-b.test");
        await expect(connecte(p)).toContainText("(admin)");
        const session = (await c.cookies(B)).filter((k) => k.name.startsWith("sb-"));
        expect(session.length).toBeGreaterThan(0);
        await c.addCookies(session.map((k) => ({ ...k, domain: `demo-a.localhost` })));
      },
    },
  ];
  for (const [i, { nom, preparer }] of cas.entries()) {
    const { context, page: p } = await autrePersonne(browser, `10.6.1.${i + 1}`);
    await preparer(p, context);
    const reponse = await p.goto(`${A}/admin/invitations`);
    const html = await reponse!.text();
    await expect(p.getByRole("heading", { name: "Page introuvable" }), nom).toBeVisible();
    await expect(p.locator('meta[name="robots"][content*="noindex"]').first(), nom).toBeAttached();
    for (const t of textesAdmin) expect(html, `${nom} : « ${t} » ne doit pas partir`).not.toContain(t);
    expect(html, nom).not.toContain("Membre Démo A");
    await context.close();
  }
});
