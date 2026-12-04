// npm run module:dev (T6a) : arguments vérifiés avant tout envoi, garde-fou de cible.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { moduleSql, parseModuleArgs } from "../../scripts/lib/module-args.mjs";

test("arguments : sous-domaine, module, on|off", () => {
  assert.deepEqual(parseModuleArgs(["demo", "pronos", "on"]), { ok: true, subdomain: "demo", module: "pronos", enabled: true });
  assert.deepEqual(parseModuleArgs([" Demo-B ", "PRONOS", "OFF"]), { ok: true, subdomain: "demo-b", module: "pronos", enabled: false });
  assert.equal(parseModuleArgs(["demo", "pronos"]).ok, false, "argument manquant");
  assert.equal(parseModuleArgs(["demo", "pronos", "oui"]).ok, false, "état autre que on/off");
  assert.equal(parseModuleArgs(["demo'; drop table x; --", "pronos", "on"]).ok, false, "sous-domaine dangereux");
  assert.equal(parseModuleArgs(["demo", "pronos'", "on"]).ok, false, "module dangereux");
  assert.equal(parseModuleArgs(["-demo", "pronos", "on"]).ok, false);
});

test("requête : seulement set_org_module et la lecture de l'état", () => {
  const sql = moduleSql({ subdomain: "demo", module: "pronos", enabled: true });
  assert.match(sql, /^select platform\.set_org_module\('demo', 'pronos', true\) as etat,/);
  assert.ok(!/\b(insert|update|delete|drop|alter)\b/i.test(sql));
});

test("le script vérifie la cible (hub-dev) avant toute requête", () => {
  const t = readFileSync("scripts/set-module-dev.mjs", "utf8");
  const garde = t.indexOf("assertDevTarget()");
  assert.ok(garde > 0);
  assert.ok(garde < t.indexOf("managementQuery(ref)") && garde < t.indexOf("await query("));
});
