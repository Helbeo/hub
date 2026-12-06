// Modules d'un CSE (T6a) : règles (module actif, tuiles) et présence de la garde
// dans chaque layout, page et action de src/app/(modules)/<module>/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { MODULES_DISPONIBLES, MODULES_EXTERNES, moduleActif, tuilesModules, type LigneModule } from "../../src/lib/modules-regles.ts";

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

const PRONOS = { code: "pronos", nom: "PRONOS", href: "/pronos", externe: false } as const;
const JARGO = { code: "jargo", nom: "JARGO", href: "/jargo", externe: false } as const;
const KOLLEX = { code: "kollex", nom: "KOLLEX", href: "https://kollex.fr", externe: true } as const;

test("tuiles : modules actifs qui ont une page ou un site, dans l'ordre", () => {
  assert.deepEqual(tuilesModules([ligne("pronos")]), [PRONOS]);
  assert.deepEqual(tuilesModules([ligne("pronos", true)]), [], "suspendu : pas de tuile");
  assert.deepEqual(tuilesModules([]), [], "aucun module : aucune tuile");
  assert.deepEqual(tuilesModules([ligne("inconnu")]), [], "module sans page ni site : pas de tuile");
  assert.deepEqual(tuilesModules([ligne("jargo"), ligne("pronos")]), [PRONOS, JARGO], "jargo (J1) : tuile après PRONOS");
});

test("tuile Kollex : site externe fixe, en première position, seulement si activé", () => {
  assert.deepEqual(MODULES_EXTERNES, { kollex: "https://kollex.fr" }, "adresse fixe, sans paramètre");
  assert.deepEqual(tuilesModules([ligne("kollex")]), [KOLLEX]);
  assert.deepEqual(tuilesModules([ligne("jargo"), ligne("pronos"), ligne("kollex")]), [KOLLEX, PRONOS, JARGO], "Kollex en premier");
  assert.deepEqual(tuilesModules([ligne("kollex", true), ligne("pronos")]), [PRONOS], "kollex suspendu : pas de tuile");
  assert.deepEqual(tuilesModules([ligne("pronos")]), [PRONOS], "kollex non activé : pas de tuile");
});

test("tuile Kollex : nouvel onglet, sans opener ni referrer", () => {
  const t = readFileSync(join("src", "app", "page.tsx"), "utf8");
  assert.match(t, /target="_blank"\s+rel="noopener noreferrer"/);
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
