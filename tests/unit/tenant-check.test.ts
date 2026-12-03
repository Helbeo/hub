// Tests de la vérification d'existence du CSE (proxy) : existe, inconnu, base
// indisponible, et cache de 60 s (résultats négatifs compris).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ORG_CACHE_TTL_MS, createOrgChecker, type OrgLookup } from "../../src/lib/tenant-check.ts";

/** Fausse base : CSE connus, panne simulée, compte des appels. */
function fakeDb(known: string[]) {
  const state = { calls: 0, down: false };
  const lookup: OrgLookup = async (subdomain) => {
    state.calls++;
    if (state.down) throw new Error("base indisponible");
    return known.includes(subdomain);
  };
  return { state, lookup };
}

function clock(start = 1_000_000) {
  const c = { t: start, now: () => c.t };
  return c;
}

test("CSE existant → exists", async () => {
  const db = fakeDb(["demo-a"]);
  const check = createOrgChecker(db.lookup, { now: clock().now });
  assert.equal(await check("demo-a"), "exists");
});

test("CSE inconnu → unknown", async () => {
  const db = fakeDb(["demo-a"]);
  const check = createOrgChecker(db.lookup, { now: clock().now });
  assert.equal(await check("inconnu"), "unknown");
});

test("base indisponible → unavailable (jamais « inconnu »)", async () => {
  const db = fakeDb(["demo-a"]);
  db.state.down = true;
  const check = createOrgChecker(db.lookup, { now: clock().now });
  assert.equal(await check("demo-a"), "unavailable");
  assert.equal(await check("inconnu"), "unavailable");
});

test("résultat positif en cache 60 s, puis nouvelle vérification", async () => {
  const db = fakeDb(["demo-a"]);
  const c = clock();
  const check = createOrgChecker(db.lookup, { now: c.now });
  assert.equal(await check("demo-a"), "exists");
  c.t += ORG_CACHE_TTL_MS - 1;
  assert.equal(await check("demo-a"), "exists");
  assert.equal(db.state.calls, 1, "une seule interrogation pendant 60 s");
  c.t += 1;
  assert.equal(await check("demo-a"), "exists");
  assert.equal(db.state.calls, 2, "nouvelle interrogation après 60 s");
});

test("résultat négatif aussi en cache 60 s (balayage de sous-domaines)", async () => {
  const db = fakeDb([]);
  const c = clock();
  const check = createOrgChecker(db.lookup, { now: c.now });
  for (let i = 0; i < 50; i++) assert.equal(await check("inconnu"), "unknown");
  assert.equal(db.state.calls, 1);
  c.t += ORG_CACHE_TTL_MS;
  assert.equal(await check("inconnu"), "unknown");
  assert.equal(db.state.calls, 2);
});

test("panne : jamais mise en cache, la base est réinterrogée dès qu'elle revient", async () => {
  const db = fakeDb(["demo-a"]);
  const check = createOrgChecker(db.lookup, { now: clock().now });
  db.state.down = true;
  assert.equal(await check("demo-a"), "unavailable");
  db.state.down = false;
  assert.equal(await check("demo-a"), "exists");
});

test("pendant une panne, le cache encore valide continue de répondre", async () => {
  const db = fakeDb(["demo-a"]);
  const check = createOrgChecker(db.lookup, { now: clock().now });
  assert.equal(await check("demo-a"), "exists");
  assert.equal(await check("inconnu"), "unknown");
  db.state.down = true;
  assert.equal(await check("demo-a"), "exists");
  assert.equal(await check("inconnu"), "unknown");
});

test("taille du cache bornée : les entrées les plus anciennes sont retirées", async () => {
  const db = fakeDb([]);
  const check = createOrgChecker(db.lookup, { now: clock().now, maxEntries: 3 });
  for (const s of ["s-1", "s-2", "s-3", "s-4"]) await check(s);
  assert.equal(db.state.calls, 4);
  await check("s-4");
  await check("s-2");
  assert.equal(db.state.calls, 4, "s-2 et s-4 encore en cache");
  await check("s-1");
  assert.equal(db.state.calls, 5, "s-1, le plus ancien, a été retiré");
});
