// Tests du choix du CSE (repris de Kollex, sans la connexion par mot de passe).
// Lancés par « npm run test:unit » et à chaque build (Vercel compris) : un
// déploiement est refusé si l'un d'eux échoue.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cheminPlateforme, estCheminPlateforme, isDevEnvironment, isPlateformeHost, readAppEnv, resolveTenant, subdomainFromHost, type AppEnv } from "../../src/lib/tenant.ts";

const PROD: AppEnv = { supabaseEnv: "prod", vercelEnv: "production", rootDomain: "hub.example" };
const PREVIEW_DEV: AppEnv = { supabaseEnv: "dev", vercelEnv: "preview" };
const LOCAL: AppEnv = { supabaseEnv: "local", rootDomain: "localhost:3000" };

const resolve = (env: AppEnv, host: string, queryCse: string | null = null, cookieCse: string | null = null) =>
  resolveTenant({ host, queryCse, cookieCse, env });

test("production : le CSE vient du sous-domaine", () => {
  const r = resolve(PROD, "demo-a.hub.example");
  assert.equal(r.subdomain, "demo-a");
  assert.equal(r.source, "subdomain");
  assert.equal(r.setCookie, null);
});

test("production : ?cse= est REFUSÉ (ignoré)", () => {
  assert.equal(resolve(PROD, "hub.example", "demo-a").subdomain, null);
  assert.equal(resolve(PROD, "hub-abc.vercel.app", "demo-a").subdomain, null);
});

test("production : le cookie de choix est ignoré et effacé", () => {
  const r = resolve(PROD, "hub.example", null, "demo-a");
  assert.equal(r.subdomain, null);
  assert.equal(r.clearCookie, true);
  assert.equal(resolve(PROD, "demo-a.hub.example", null, "demo-b").clearCookie, true);
});

test("production : ?cse= ne remplace jamais le sous-domaine", () => {
  assert.equal(resolve(PROD, "demo-a.hub.example", "demo-b").subdomain, "demo-a");
  assert.equal(resolve(PROD, "demo-a.hub.example", null, "demo-b").subdomain, "demo-a");
});

test("déploiement de production Vercel branché sur la base de dev : ?cse= refusé", () => {
  assert.equal(isDevEnvironment({ supabaseEnv: "dev", vercelEnv: "production" }), false);
  assert.equal(resolve({ supabaseEnv: "dev", vercelEnv: "production" }, "hub.vercel.app", "demo-a").subdomain, null);
});

test("variables absentes ou inconnues : règles de production", () => {
  assert.equal(isDevEnvironment({}), false);
  assert.equal(resolve({}, "hub.vercel.app", "demo-a").subdomain, null);
  for (const v of ["prod", "DEV", "Local", "dev ", ""]) {
    assert.equal(isDevEnvironment({ supabaseEnv: v }), false, v);
  }
});

test("readAppEnv lit SUPABASE_ENV, VERCEL_ENV et ROOT_DOMAIN", () => {
  assert.deepEqual(readAppEnv({ SUPABASE_ENV: "local", VERCEL_ENV: "preview", ROOT_DOMAIN: "localhost:3000" }), {
    supabaseEnv: "local",
    vercelEnv: "preview",
    rootDomain: "localhost:3000",
  });
});

test("préversion sur la base de dev : ?cse=demo-a choisit le CSE et le mémorise", () => {
  const r = resolve(PREVIEW_DEV, "hub-git-main-equipe.vercel.app", "Demo-A");
  assert.equal(r.subdomain, "demo-a");
  assert.equal(r.source, "query");
  assert.equal(r.setCookie, "demo-a");
});

test("préversion : le cookie garde le choix sur les pages suivantes", () => {
  const r = resolve(PREVIEW_DEV, "hub-git-main-equipe.vercel.app", null, "demo-a");
  assert.equal(r.subdomain, "demo-a");
  assert.equal(r.source, "cookie");
  assert.equal(r.setCookie, null);
});

test("préversion : ?cse= invalide ou vide → aucun CSE, cookie effacé", () => {
  for (const bad of ["", " ", "a", "demo_a", "../x", "demo-a.evil", "www", "api", "admin", "app", "x".repeat(41)]) {
    const r = resolve(PREVIEW_DEV, "x.vercel.app", bad, "demo-a");
    assert.equal(r.subdomain, null, `?cse=${bad}`);
    assert.equal(r.clearCookie, true);
    assert.equal(r.setCookie, null);
  }
});

test("préversion : cookie invalide → ignoré et effacé", () => {
  const r = resolve(PREVIEW_DEV, "x.vercel.app", null, "../../etc");
  assert.equal(r.subdomain, null);
  assert.equal(r.clearCookie, true);
});

test("local : sous-domaine demo-a.localhost:3000", () => {
  assert.equal(resolve(LOCAL, "demo-a.localhost:3000").subdomain, "demo-a");
  assert.equal(resolve(LOCAL, "DEMO-A.localhost:3000").subdomain, "demo-a");
  assert.equal(resolve(LOCAL, "localhost:3000").subdomain, null);
  assert.equal(resolve(LOCAL, "localhost:3000", "demo-b").subdomain, "demo-b");
});

test("ports : le port fait partie du domaine racine", () => {
  assert.equal(subdomainFromHost("demo-a.localhost:3000", "localhost:3000"), "demo-a");
  assert.equal(subdomainFromHost("demo-a.localhost:3100", "localhost:3000"), null);
  assert.equal(subdomainFromHost("demo-a.localhost", "localhost:3000"), null);
  assert.equal(subdomainFromHost("demo-a.localhost:3100", "localhost:3100"), "demo-a");
  assert.equal(subdomainFromHost("demo-a.hub.example:443", "hub.example"), null);
});

test("sous-domaines : un seul niveau, format strict", () => {
  assert.equal(subdomainFromHost("a.b.hub.example", "hub.example"), null);
  assert.equal(subdomainFromHost("hub.example", "hub.example"), null);
  assert.equal(subdomainFromHost("www.hub.example", "hub.example"), null);
  assert.equal(subdomainFromHost("demo-a.autre.fr", "hub.example"), null);
  assert.equal(subdomainFromHost("demo-ahub.example", "hub.example"), null);
  assert.equal(subdomainFromHost("demo-a.hub.example", undefined), null);
  assert.equal(subdomainFromHost("demo-a.hub.example", ""), null);
});

test("en-tête forgé : la résolution ne dépend que de l'hôte, de ?cse= et du cookie", () => {
  // resolveTenant ne reçoit jamais l'en-tête interne x-hub-cse : le proxy le supprime
  // puis le recalcule. Sans CSE dans l'hôte, en production : aucun CSE.
  assert.equal(resolve(PROD, "hub.example").subdomain, null);
  assert.equal(resolve(PROD, "autre.example").subdomain, null);
});

// -----------------------------------------------------------------------------
// T6b : mise en ligne de dev sur hub.bressia.fr (domaine racine à plusieurs niveaux).
// Variables du déploiement Vercel : SUPABASE_ENV=dev, VERCEL_ENV=production,
// ROOT_DOMAIN=hub.bressia.fr → règles de production (ni ?cse= ni cookie).
// -----------------------------------------------------------------------------
const BRESSIA = readAppEnv({ SUPABASE_ENV: "dev", VERCEL_ENV: "production", ROOT_DOMAIN: "hub.bressia.fr" });

test("hub.bressia.fr : le déploiement de dev suit les règles de production", () => {
  assert.equal(isDevEnvironment(BRESSIA), false);
  assert.equal(resolve(BRESSIA, "hub.bressia.fr", "demo-a").subdomain, null, "?cse= ignoré");
  assert.equal(resolve(BRESSIA, "hub.bressia.fr", null, "demo-a").subdomain, null, "cookie ignoré");
  assert.equal(resolve(BRESSIA, "hub.bressia.fr", null, "demo-a").clearCookie, true, "et effacé");
});

test("hub.bressia.fr : un seul CSE par sous-domaine direct de hub.bressia.fr", () => {
  assert.equal(resolve(BRESSIA, "demo-a.hub.bressia.fr").subdomain, "demo-a");
  assert.equal(resolve(BRESSIA, "DEMO-A.HUB.BRESSIA.FR").subdomain, "demo-a");
  assert.equal(resolve(BRESSIA, "demo-b.hub.bressia.fr").subdomain, "demo-b");
  // Aucun CSE → 404 « CSE introuvable » (proxy) :
  assert.equal(resolve(BRESSIA, "hub.bressia.fr").subdomain, null, "domaine racine du HUB");
  assert.equal(resolve(BRESSIA, "x.demo-a.hub.bressia.fr").subdomain, null, "deux niveaux");
  assert.equal(resolve(BRESSIA, "demo-a.bressia.fr").subdomain, null, "sous-domaine de bressia.fr (vitrine)");
  assert.equal(resolve(BRESSIA, "bressia.fr").subdomain, null, "vitrine");
  assert.equal(resolve(BRESSIA, "www.bressia.fr").subdomain, null, "vitrine");
  assert.equal(resolve(BRESSIA, "www.hub.bressia.fr").subdomain, null, "réservé");
  assert.equal(resolve(BRESSIA, "demo-ahub.bressia.fr").subdomain, null, "sans point");
  assert.equal(resolve(BRESSIA, "demo-a.hub.bressia.fr.evil.example").subdomain, null, "autre domaine");
  assert.equal(resolve(BRESSIA, "hub-git-main.vercel.app", "demo-a").subdomain, null, "adresse Vercel : aucun CSE en production");
});

test("hub.bressia.fr : ports (le port fait partie du domaine racine, règle stricte)", () => {
  // Sans port dans ROOT_DOMAIN : un hôte avec port n'est jamais un CSE (un navigateur n'envoie pas :443).
  assert.equal(resolve(BRESSIA, "demo-a.hub.bressia.fr:443").subdomain, null);
  assert.equal(resolve(BRESSIA, "demo-a.hub.bressia.fr:3000").subdomain, null);
  assert.equal(resolve(BRESSIA, "hub.bressia.fr:443").subdomain, null);
  // Avec port dans ROOT_DOMAIN : seul ce port.
  const avecPort = { ...BRESSIA, rootDomain: "hub.bressia.fr:3000" };
  assert.equal(resolve(avecPort, "demo-a.hub.bressia.fr:3000").subdomain, "demo-a");
  assert.equal(resolve(avecPort, "demo-a.hub.bressia.fr").subdomain, null);
  assert.equal(resolve(avecPort, "demo-a.hub.bressia.fr:3001").subdomain, null);
  assert.equal(resolve(avecPort, "x.demo-a.hub.bressia.fr:3000").subdomain, null);
  assert.equal(resolve(avecPort, "demo-a.bressia.fr:3000").subdomain, null);
  assert.equal(resolve(avecPort, "hub.bressia.fr:3000").subdomain, null);
});

test("plateforme : admin.<domaine> seulement, chemins internes /plateforme", () => {
  assert.equal(isPlateformeHost("admin.hub.example", "hub.example"), true);
  assert.equal(isPlateformeHost("ADMIN.hub.example", "hub.example"), true);
  assert.equal(isPlateformeHost("admin.localhost:3100", "localhost:3100"), true);
  assert.equal(isPlateformeHost("demo-a.hub.example", "hub.example"), false);
  assert.equal(isPlateformeHost("hub.example", "hub.example"), false);
  assert.equal(isPlateformeHost("admin.autre.example", "hub.example"), false);
  assert.equal(isPlateformeHost("admin.hub.example", undefined), false);
  assert.equal(cheminPlateforme("/"), "/plateforme");
  assert.equal(cheminPlateforme("/nouveau"), "/plateforme/nouveau");
  assert.equal(estCheminPlateforme("/plateforme"), true);
  assert.equal(estCheminPlateforme("/plateforme/nouveau"), true);
  assert.equal(estCheminPlateforme("/plateformes"), false);
  assert.equal(estCheminPlateforme("/"), false);
  // « admin » ne peut jamais être un CSE.
  assert.equal(resolve(PROD, "admin.hub.example").subdomain, null);
});
