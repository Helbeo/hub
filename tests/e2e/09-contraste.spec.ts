// Contraste des textes (WCAG AA, outil axe) sur tous les écrans de la plateforme, pour
// demo-a (bleu) et demo-b (vert) : thème sombre (salariés) et thème clair (admin du CSE).
// Repris de Kollex (tests/e2e/17-contraste.spec.ts), T6e.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { ROOT_DOMAIN } from "../../playwright.config";
import { unavailableResponse } from "../../src/lib/proxy-pages";
import { demanderConnexion, dernierEmail } from "./mailpit";

const n = Date.now();
const CSE = [
  { cle: "demo-a", origine: `http://demo-a.${ROOT_DOMAIN}`, membre: "membre@demo-a.test", admin: "admin@demo-a.test", domaine: "demo-a.test" },
  { cle: "demo-b", origine: `http://demo-b.${ROOT_DOMAIN}`, membre: "membre@demo-b.test", admin: "admin@demo-b.test", domaine: "demo-b.test" },
] as const;

async function violations(page: Page): Promise<string[]> {
  await page.waitForLoadState("networkidle");
  const res = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
  return res.violations.flatMap((v) => v.nodes.map((nd) => `${page.url()} — ${nd.target.join(" ")} : ${nd.failureSummary?.split("\n").pop()}`));
}

async function seConnecter(page: Page, origine: string, email: string) {
  await demanderConnexion(page, origine, email);
  await page.getByLabel("Code reçu par e-mail").fill((await dernierEmail(email)).code);
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

async function nouvellePersonne(context: BrowserContext, ip: string): Promise<Page> {
  await context.clearCookies();
  const page = await context.newPage();
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  return page;
}

for (const [i, cse] of CSE.entries()) {
  test(`${cse.cle} : contraste AA sur tous les écrans`, async ({ context }) => {
    test.setTimeout(180_000);
    const autre = CSE[1 - i];
    const problemes: string[] = [];

    // Visiteur (thème sombre).
    let page = await nouvellePersonne(context, `10.9.${i}.1`);
    for (const chemin of ["/", "/connexion", "/connexion?etape=code&erreur=code", "/auth/confirmer?token_hash=contraste000000000000&type=email", "/auth/confirmer?erreur=lien", "/page-inexistante"]) {
      await page.goto(`${cse.origine}${chemin}`);
      problemes.push(...(await violations(page)));
    }
    await demanderConnexion(page, cse.origine, `contraste-${n}@ailleurs.test`);
    problemes.push(...(await violations(page)));
    await page.close();

    // Membre : accueil ; sa session recopiée sur l'autre CSE : encadré « pas accès ».
    page = await nouvellePersonne(context, `10.9.${i}.2`);
    await seConnecter(page, cse.origine, cse.membre);
    problemes.push(...(await violations(page)));
    const session = (await context.cookies(cse.origine)).filter((k) => k.name.startsWith("sb-"));
    await context.addCookies(session.map((k) => ({ ...k, domain: new URL(autre.origine).hostname })));
    await page.goto(`${autre.origine}/`);
    await expect(page.getByTestId("sans-acces")).toBeVisible();
    problemes.push(...(await violations(page)));
    await page.close();

    // Compte sans CSE : /bienvenue.
    page = await nouvellePersonne(context, `10.9.${i}.3`);
    await seConnecter(page, cse.origine, `contraste-${n}@${cse.domaine}`);
    await expect(page).toHaveURL(`${cse.origine}/bienvenue`);
    problemes.push(...(await violations(page)));
    await page.close();

    // Admin (thème clair).
    page = await nouvellePersonne(context, `10.9.${i}.4`);
    await seConnecter(page, cse.origine, cse.admin);
    for (const chemin of ["/admin/invitations", "/admin/membres"]) {
      await page.goto(`${cse.origine}${chemin}`);
      problemes.push(...(await violations(page)));
    }
    await page.close();

    expect(problemes).toEqual([]);
  });
}

test("pages du proxy (CSE introuvable, 503) : contraste AA", async ({ page }) => {
  await page.goto(`http://inconnu.${ROOT_DOMAIN}/`);
  const problemes = await violations(page);
  await page.setContent(await unavailableResponse().text());
  problemes.push(...(await violations(page)));
  expect(problemes).toEqual([]);
});
