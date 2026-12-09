// Modules par CSE (T6a) : tuiles de l'accueil et garde du module PRONOS.
// Seed local : PRONOS, Kollex, Boîte à idées, Sondages et Petites annonces actifs sur demo-a seulement. Chaque test simule ses propres IP.
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { capturer } from "./captures";
import { demanderConnexion, dernierEmail } from "./mailpit";

const A = `http://demo-a.${ROOT_DOMAIN}`;
const B = `http://demo-b.${ROOT_DOMAIN}`;
// Compte « sans CSE » : adresse unique du domaine autorisé de demo-a, connectée sans rejoindre (T6d).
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

// Textes du module : ne doivent jamais partir vers un compte qui n'y a pas accès.
const TEXTES_MODULE = ["Coupe de démonstration", "À pronostiquer", "Concours en cours", "module-pronos"];

test("membre de demo-a : tuiles Kollex (en premier, vers demo-a.kollex.fr) et PRONOS sur l'accueil, page /pronos", async ({ page }) => {
  await depuisIp(page, "10.8.0.1");
  await seConnecter(page, A, "membre@demo-a.test");
  await expect(connecte(page)).toHaveText("Connecté : Membre Démo A (membre)");
  const tuiles = page.getByTestId("tuile-module");
  await expect(tuiles).toHaveCount(5);
  await expect(page.getByTestId("nom-module")).toHaveText(["Kollex", "PRONOS", "Boîte à idées", "Sondages", "Petites annonces"]);
  await capturer(page, "12-accueil-modules");

  // Kollex : site externe, nouvel onglet, sans opener ni referrer (pas d'ouverture : site hors CI).
  const kollex = page.getByRole("link", { name: "Kollex (nouvel onglet)" });
  await expect(kollex).toHaveAttribute("href", "https://demo-a.kollex.fr");
  await expect(kollex).toHaveAttribute("target", "_blank");
  await expect(kollex).toHaveAttribute("rel", "noopener noreferrer");

  await tuiles.filter({ hasText: "PRONOS" }).click();
  await expect(page).toHaveURL(`${A}/pronos`);
  await expect(page.getByRole("heading", { name: "PRONOS", exact: true })).toBeVisible();
  await expect(page.getByRole("main").getByTestId("nom-cse")).toHaveText("CSE Démo A");
  await page.getByRole("link", { name: "Retour à l'accueil" }).click();
  await expect(connecte(page)).toBeVisible();
});

test("refus : membre de demo-b (sans module), visiteur, compte sans CSE, membre d'un autre CSE → « introuvable », sans contenu du module", async ({ page, browser }) => {
  test.setTimeout(120_000);
  // Membre de demo-b : aucune tuile sur son accueil.
  await depuisIp(page, "10.8.1.1");
  await seConnecter(page, B, "membre@demo-b.test");
  await expect(connecte(page)).toHaveText("Connecté : Membre Démo B (membre)");
  await expect(page.getByTestId("modules")).toHaveCount(0);
  await expect(page.getByTestId("tuile-module")).toHaveCount(0);

  const cas: { nom: string; url: string; preparer: (p: Page, c: BrowserContext) => Promise<void> }[] = [
    { nom: "membre de demo-b (module non activé)", url: `${B}/pronos`, preparer: async (p) => seConnecter(p, B, "membre@demo-b.test") },
    { nom: "visiteur sur demo-a", url: `${A}/pronos`, preparer: async () => {} },
    { nom: "compte sans CSE sur demo-a", url: `${A}/pronos`, preparer: async (p) => seConnecter(p, A, `sans-cse-${n}@demo-a.test`) },
    {
      // Un membre de demo-b ne peut pas garder de session sur demo-a (déconnecté sur place) :
      // ses cookies de session de demo-b sont recopiés vers demo-a, qui a le module.
      nom: "membre d'un autre CSE sur demo-a",
      url: `${A}/pronos`,
      preparer: async (p, c) => {
        await seConnecter(p, B, "membre@demo-b.test");
        const session = (await c.cookies(B)).filter((k) => k.name.startsWith("sb-"));
        expect(session.length).toBeGreaterThan(0);
        await c.addCookies(session.map((k) => ({ ...k, domain: "demo-a.localhost" })));
      },
    },
  ];
  for (const [i, { nom, url, preparer }] of cas.entries()) {
    const { context, page: p } = await autrePersonne(browser, `10.8.2.${i + 1}`);
    await preparer(p, context);
    const reponse = await p.goto(url);
    const html = await reponse!.text();
    await expect(p.getByRole("heading", { name: "Page introuvable" }), nom).toBeVisible();
    await expect(p.locator('meta[name="robots"][content*="noindex"]').first(), nom).toBeAttached();
    for (const t of TEXTES_MODULE) expect(html, `${nom} : « ${t} » ne doit pas partir`).not.toContain(t);
    await context.close();
  }

  // Visiteur sur l'accueil de demo-a : aucune tuile (les modules ne sont lus que pour un membre).
  const visiteur = await autrePersonne(browser, "10.8.3.1");
  await visiteur.page.goto(`${A}/`);
  await expect(visiteur.page.getByRole("link", { name: "Se connecter" })).toBeVisible();
  await expect(visiteur.page.getByTestId("tuile-module")).toHaveCount(0);
  await visiteur.context.close();
});
