// Captures de la direction artistique (T6e) : chaque écran de la plateforme, sur demo-a
// (bleu) et demo-b (vert), en mobile et en bureau. Aucune assertion sur l'apparence :
// ce fichier sert à comparer « avant » et « après » (artefact de la CI, dossier
// playwright-captures/da/<format>/). Lancé en dernier : il crée des comptes « sans CSE ».
import { devices, expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { unavailableResponse } from "../../src/lib/proxy-pages";
import { demanderConnexion, dernierEmail } from "./mailpit";

const n = Date.now();
const iphone = devices["iPhone 13"];
const FORMATS = {
  mobile: { viewport: iphone.viewport, deviceScaleFactor: iphone.deviceScaleFactor, isMobile: true, hasTouch: true, userAgent: iphone.userAgent },
  bureau: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
} as const;
type Format = keyof typeof FORMATS;

const CSE = [
  { cle: "demo-a", origine: `http://demo-a.${ROOT_DOMAIN}`, membre: "membre@demo-a.test", admin: "admin@demo-a.test", domaine: "demo-a.test" },
  { cle: "demo-b", origine: `http://demo-b.${ROOT_DOMAIN}`, membre: "membre@demo-b.test", admin: "admin@demo-b.test", domaine: "demo-b.test" },
] as const;

let ip = 0;
async function contexte(browser: Browser, format: Format): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ ...FORMATS[format], locale: "fr-FR", timezoneId: "Europe/Paris" });
  const page = await context.newPage();
  // Une IP simulée par contexte : la limite de 20 essais par heure ne mélange rien.
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.99.${format === "mobile" ? 1 : 2}.${++ip}` });
  return { context, page };
}

async function capture(page: Page, format: Format, nom: string) {
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `playwright-captures/da/${format}/${nom}.png`, fullPage: true });
}

async function seConnecter(page: Page, origine: string, email: string) {
  await demanderConnexion(page, origine, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

/** Recopie la session d'un CSE vers un autre sous-domaine (compte d'un autre CSE). */
async function recopierSession(context: BrowserContext, de: string, vers: string) {
  const session = (await context.cookies(de)).filter((k) => k.name.startsWith("sb-"));
  expect(session.length).toBeGreaterThan(0);
  await context.addCookies(session.map((k) => ({ ...k, domain: new URL(vers).hostname })));
}

for (const format of Object.keys(FORMATS) as Format[]) {
  test(`captures de la DA — ${format}`, async ({ browser }) => {
    test.setTimeout(300_000);

    for (const cse of CSE) {
      const autre = CSE.find((c) => c.cle !== cse.cle)!;

      // Visiteur : accueil, connexion (adresse puis code), lien de l'e-mail, 404.
      const v = await contexte(browser, format);
      await v.page.goto(`${cse.origine}/`);
      await capture(v.page, format, `${cse.cle}-accueil-visiteur`);
      await v.page.goto(`${cse.origine}/connexion`);
      await capture(v.page, format, `${cse.cle}-connexion-adresse`);
      await demanderConnexion(v.page, cse.origine, `capture-${format}-${n}@ailleurs.test`);
      await capture(v.page, format, `${cse.cle}-connexion-code`);
      await v.page.goto(`${cse.origine}/connexion?etape=code&erreur=code`);
      await capture(v.page, format, `${cse.cle}-connexion-code-erreur`);
      await v.page.goto(`${cse.origine}/auth/confirmer?token_hash=capture0000000000000000&type=email`);
      await capture(v.page, format, `${cse.cle}-confirmer`);
      await v.page.goto(`${cse.origine}/auth/confirmer?erreur=lien`);
      await capture(v.page, format, `${cse.cle}-confirmer-invalide`);
      await v.page.goto(`${cse.origine}/page-inexistante`);
      await capture(v.page, format, `${cse.cle}-404`);
      await v.context.close();

      // Membre : accueil (tuiles des modules), puis sa session recopiée sur l'autre CSE.
      const m = await contexte(browser, format);
      await seConnecter(m.page, cse.origine, cse.membre);
      await capture(m.page, format, `${cse.cle}-accueil-membre`);
      await recopierSession(m.context, cse.origine, autre.origine);
      await m.page.goto(`${autre.origine}/`);
      await capture(m.page, format, `${autre.cle}-sans-acces`);
      await m.context.close();

      // Compte sans CSE (adresse du domaine autorisé, pas encore membre) : /bienvenue.
      const b = await contexte(browser, format);
      await seConnecter(b.page, cse.origine, `capture-${format}-${n}@${cse.domaine}`);
      await expect(b.page).toHaveURL(`${cse.origine}/bienvenue`);
      await capture(b.page, format, `${cse.cle}-bienvenue`);
      await b.context.close();

      // Admin : espace d'administration (thème clair prévu).
      const a = await contexte(browser, format);
      await seConnecter(a.page, cse.origine, cse.admin);
      await a.page.goto(`${cse.origine}/admin/invitations`);
      await capture(a.page, format, `${cse.cle}-admin-invitations`);
      await a.page.goto(`${cse.origine}/admin/membres`);
      await capture(a.page, format, `${cse.cle}-admin-membres`);
      await a.context.close();
    }

    // Pages renvoyées par le proxy (communes à tous les CSE) : « CSE introuvable » (réelle)
    // et 503 (HTML exact du proxy, la base ne pouvant pas être coupée pendant les tests).
    const p = await contexte(browser, format);
    await p.page.goto(`http://inconnu.${ROOT_DOMAIN}/`);
    await capture(p.page, format, "cse-introuvable");
    await p.page.setContent(await unavailableResponse().text());
    await capture(p.page, format, "503");
    await p.context.close();
  });
}
