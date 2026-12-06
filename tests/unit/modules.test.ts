// Modules d'un CSE (T6a) : règles (module actif, tuiles) et présence de la garde
// dans chaque layout, page et action de src/app/(modules)/<module>/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { MODULES_DISPONIBLES, moduleActif, tuilesModules, type LigneModule } from "../../src/lib/modules-regles.ts";

const ligne = (module: string, suspendu = false): LigneModule => ({
  module,
  disabled_at: suspendu ? "2027-01-01T00:00:00Z" : null,
  modules: { name: module.toUpperCase() },
});

test("module actif : activé pour le CSE et non suspendu", () => {
  assert.equal(moduleActif([ligne("pronos")], "pronos"), true);
  assert.equal(moduleActif([ligne("pronos", true)], "pronos"), false, "suspendu");
  assert.equal(moduleActif([ligne("kollex")], "pronos"), false, "autre module");
  assert.equal(moduleActif([], "pronos"), false, "aucun module");
});

test("tuiles : modules actifs qui ont une page, dans l'ordre", () => {
  assert.deepEqual(tuilesModules([ligne("kollex"), ligne("pronos")]), [{ code: "pronos", nom: "PRONOS", href: "/pronos" }]);
  assert.deepEqual(tuilesModules([ligne("pronos", true)]), [], "suspendu : pas de tuile");
  assert.deepEqual(tuilesModules([]), [], "aucun module : aucune tuile");
  assert.deepEqual(tuilesModules([ligne("kollex")]), [], "kollex : pas encore de page");
  assert.deepEqual(
    tuilesModules([ligne("jargo"), ligne("pronos")]),
    [{ code: "pronos", nom: "PRONOS", href: "/pronos" }, { code: "jargo", nom: "JARGO", href: "/jargo" }],
    "jargo (J1) : tuile après PRONOS",
  );
});

test("garde : le layout, chaque page et chaque action d'un module la vérifient, avec SON code", () => {
  const fichiers = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? fichiers(join(dir, f)) : [join(dir, f)]));
  const racine = join("src", "app", "(modules)");
  const dossiers = readdirSync(racine).filter((d) => statSync(join(racine, d)).isDirectory());
  // Chaque dossier de module est un module connu, et chaque module disponible a son dossier.
  assert.deepEqual([...dossiers].sort(), [...MODULES_DISPONIBLES].sort());
  // Rien d'autre à la racine du groupe (pas de page ni de layout commun hors garde).
  assert.deepEqual(readdirSync(racine).filter((f) => !dossiers.includes(f)), []);

  for (const code of dossiers) {
    const dossier = join(racine, code);
    const tous = fichiers(dossier);
    const garde = new RegExp(`await exigerModule\\("${code}"\\)`);
    const layout = join(dossier, "layout.tsx");
    assert.ok(tous.includes(layout), `${code} : layout.tsx obligatoire`);
    for (const f of tous.filter((f) => /(layout|page)\.tsx$/.test(f))) {
      const t = readFileSync(f, "utf8");
      assert.match(t, garde, f);
      assert.ok(!/export (const|async function) (metadata|generateMetadata)/.test(t), `${f} : pas de métadonnées avant la garde`);
    }
    for (const a of tous.filter((f) => /actions\.ts$/.test(f))) {
      const t = readFileSync(a, "utf8");
      assert.match(t, /^"use server";/, a);
      const exportees = [...t.matchAll(/^export async function (\w+)\([^)]*\)[^{]*\{\n([^\n]*)\n([^\n]*)/gm)];
      assert.ok(exportees.length > 0, a);
      for (const [, nom, l1, l2] of exportees) {
        assert.match(l1, new RegExp(`const session = await getModuleSession\\("${code}"\\);`), `${a} : ${nom}`);
        assert.match(l2, /if \(!session\) return/, `${a} : ${nom}`);
      }
    }
    // Aucun autre type de fichier (route d'API, métadonnées, etc.) n'échappe à ces règles.
    assert.deepEqual(tous.filter((f) => !/(layout|page)\.tsx$|actions\.ts$/.test(f)), [], code);
  }
});
