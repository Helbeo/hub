// État de la session (T4) : anonymous | no-org | wrong-org | ok.
import { test } from "node:test";
import assert from "node:assert/strict";
import { classifySession, type Membership } from "../../src/lib/session-state.ts";

const M: Membership = { user_id: "u1", org_id: "o-a", role: "member", display_name: "Membre Démo A" };
const A = { name: "CSE Démo A", subdomain: "demo-a" };

test("pas de compte connecté → anonymous (même avec une adhésion fournie)", () => {
  assert.deepEqual(classifySession({ userId: null, membership: null, tenantSubdomain: "demo-a" }), { kind: "anonymous" });
  assert.deepEqual(classifySession({ userId: null, membership: { ...M, org: A }, tenantSubdomain: "demo-a" }), { kind: "anonymous" });
});

test("compte sans adhésion → no-org", () => {
  assert.deepEqual(classifySession({ userId: "u1", membership: null, tenantSubdomain: "demo-a" }), { kind: "no-org" });
});

test("adhésion dont le CSE est illisible → no-org (message neutre)", () => {
  assert.deepEqual(classifySession({ userId: "u1", membership: { ...M, org: null }, tenantSubdomain: "demo-a" }), { kind: "no-org" });
});

test("adhésion d'un autre compte → no-org (jamais ok)", () => {
  assert.equal(classifySession({ userId: "u2", membership: { ...M, org: A }, tenantSubdomain: "demo-a" }).kind, "no-org");
});

test("membre d'un autre CSE → wrong-org, sans le nom ni l'adresse de l'autre CSE (T6d)", () => {
  assert.deepEqual(classifySession({ userId: "u1", membership: { ...M, org: A }, tenantSubdomain: "demo-b" }), { kind: "wrong-org" });
});

test("membre du CSE de l'adresse → ok, avec l'adhésion et le CSE", () => {
  assert.deepEqual(classifySession({ userId: "u1", membership: { ...M, org: A }, tenantSubdomain: "demo-a" }), { kind: "ok", membership: M, org: A });
  const admin = classifySession({ userId: "u1", membership: { ...M, role: "admin", org: A }, tenantSubdomain: "demo-a" });
  assert.equal(admin.kind === "ok" && admin.membership.role, "admin");
});
