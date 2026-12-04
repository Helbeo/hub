// Build de production (T5b, T6b) : il échoue si une variable manque ou est mal formée.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { problemesProduction } from "../../scripts/lib/production-env.mjs";

const OK = {
  SUPABASE_SECRET_KEY: "sb_secret_" + "x".repeat(30),
  JOIN_ATTEMPT_SECRET: "y".repeat(43),
  ROOT_DOMAIN: "hub.bressia.fr",
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnop.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_" + "z".repeat(20),
  SUPABASE_ENV: "dev",
};

test("variables correctes : aucun problème", () => {
  assert.deepEqual(problemesProduction(OK), []);
  assert.deepEqual(problemesProduction({ ...OK, SUPABASE_ENV: "prod", ROOT_DOMAIN: "cse.exemple.fr" }), []);
});

test("chaque variable manquante est signalée", () => {
  for (const k of Object.keys(OK)) {
    const reste: Record<string, string> = { ...OK };
    delete reste[k];
    assert.equal(problemesProduction(reste).length, 1, k);
    assert.match(problemesProduction(reste)[0], new RegExp(k), k);
  }
});

test("ROOT_DOMAIN : nom de domaine seul", () => {
  for (const mauvais of ["https://hub.bressia.fr", "hub.bressia.fr/", "hub.bressia.fr:443", "Hub.Bressia.fr", "localhost:3000", "hub", "*.hub.bressia.fr", " "]) {
    assert.equal(problemesProduction({ ...OK, ROOT_DOMAIN: mauvais }).length, 1, mauvais);
  }
});

test("adresse et clés Supabase bien formées", () => {
  assert.equal(problemesProduction({ ...OK, NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co/" }).length, 1);
  assert.equal(problemesProduction({ ...OK, NEXT_PUBLIC_SUPABASE_URL: "http://abc.supabase.co" }).length, 1);
  assert.equal(problemesProduction({ ...OK, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_x" }).length, 1, "clé secrète à la place de la publique");
  assert.equal(problemesProduction({ ...OK, SUPABASE_SECRET_KEY: "sb_publishable_x" }).length, 1, "clé publique à la place de la secrète");
  assert.equal(problemesProduction({ ...OK, JOIN_ATTEMPT_SECRET: "court" }).length, 1);
  assert.equal(problemesProduction({ ...OK, SUPABASE_ENV: "local" }).length, 1);
});

test("le build échoue en production Vercel, pas ailleurs", () => {
  const lancer = (env: Record<string, string>) => {
    try {
      execFileSync("node", ["scripts/check-server-secrets.mjs"], { env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv, stdio: "pipe" });
      return 0;
    } catch (e) {
      return (e as { status: number }).status;
    }
  };
  assert.equal(lancer({ ...OK, VERCEL_ENV: "production" }), 0);
  assert.equal(lancer({ ...OK, VERCEL_ENV: "production", ROOT_DOMAIN: "https://hub.bressia.fr" }), 1);
  assert.equal(lancer({ VERCEL_ENV: "production" }), 1);
  assert.equal(lancer({ VERCEL_ENV: "preview" }), 0, "préversion : avertissement seulement");
  assert.equal(lancer({}), 0, "local : avertissement seulement");
});
