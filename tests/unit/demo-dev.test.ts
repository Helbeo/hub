// npm run demo:dev (T6b) : arguments, garde-fou de cible, échappement de l'adresse,
// et aucune adresse personnelle dans le dépôt (l'adresse n'arrive qu'à l'exécution).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { demoSql, parseDemoArgs, sqlLiteral } from "../../scripts/lib/demo-args.mjs";

test("arguments : --admin-email seulement, adresse valide", () => {
  assert.deepEqual(parseDemoArgs(["--admin-email", " Prenom.Nom@Exemple.FR "]), { ok: true, email: "prenom.nom@exemple.fr" });
  assert.deepEqual(parseDemoArgs(["--admin-email=a@b.fr"]), { ok: true, email: "a@b.fr" });
  for (const bad of [
    [],
    ["a@b.fr"],
    ["--email", "a@b.fr"],
    ["--admin-email"],
    ["--admin-email", "a@b.fr", "--super"],
    ["--admin-email", "pas-une-adresse"],
    ["--admin-email", "a@b"],
    ["--admin-email", "o'brien@b.fr"],
    ["--admin-email", "a@b.fr'; drop table x; --"],
    ["--admin-email", "a b@c.fr"],
    ["--admin-email", "a\\b@c.fr"],
    ["--admin-email", "x".repeat(250) + "@a.fr"],
  ]) {
    assert.equal(parseDemoArgs(bad).ok, false, JSON.stringify(bad));
  }
});

test("échappement : apostrophes doublées, une seule substitution", () => {
  assert.equal(sqlLiteral("o'brien"), "'o''brien'");
  const sql = demoSql("a@b.fr");
  assert.ok(sql.includes("lower(btrim('a@b.fr'))"));
  assert.ok(!sql.includes(":'admin_email'"));
  // Les motifs spéciaux de String.replace ($&, $') ne sont pas interprétés.
  assert.ok(demoSql("x", "select :'admin_email'").endsWith("'x'"));
  assert.equal(demoSql("$&", "select :'admin_email'"), "select '$&'");
  assert.throws(() => demoSql("a@b.fr", "select 1"), /exactement une fois/);
  assert.throws(() => demoSql("a@b.fr", "select :'admin_email', :'admin_email'"), /exactement une fois/);
});

test("le script vérifie la cible (hub-dev) avant toute requête, et seulement --admin-email", () => {
  const t = readFileSync("scripts/demo-dev.mjs", "utf8");
  const garde = t.indexOf("assertDevTarget()");
  assert.ok(garde > 0);
  assert.ok(garde < t.indexOf("managementQuery(ref)") && garde < t.indexOf("await query("));
  assert.ok(t.indexOf("parseDemoArgs(") < garde, "arguments vérifiés avant tout");
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(pkg.scripts["demo:dev"], "node scripts/demo-dev.mjs");
});

// Domaines factices autorisés dans le dépôt : réservés (.test, .local, .example) ou
// exemples de formulaire et de tests ; plus l'adresse sans réponse de l'auteur des commits (Claude).
const DOMAINES_FACTICES = /(\.test|\.local|\.example|^(a|b|c)\.fr|^email\.com|^exemple\.fr|^entreprise\.fr|^example\.(com|org))$/i;
// noreply@bressia.fr : expéditeur des e-mails du HUB (SMTP Brevo, T6c), pas une personne.
const ADRESSES_PERMISES = new Set(["noreply@anthropic.com", "noreply@bressia.fr"]);

test("aucune adresse e-mail réelle dans le dépôt (l'adresse du premier admin n'arrive qu'à l'exécution)", () => {
  const fichiers = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
  const trouvees: string[] = [];
  for (const f of fichiers) {
    if (/\.(png|jpe?g|ico|webp|woff2?)$/i.test(f) || f === "package-lock.json") continue;
    let t: string;
    try {
      t = readFileSync(f, "utf8");
    } catch {
      continue;
    }
    for (const [adresse, domaine] of t.matchAll(/[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g)) {
      if (!DOMAINES_FACTICES.test(domaine) && !ADRESSES_PERMISES.has(adresse)) trouvees.push(`${f} : ${adresse}`);
    }
  }
  assert.deepEqual(trouvees, []);
});
