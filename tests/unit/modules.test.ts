// Modules d'un CSE (T6a) : règles (module actif, tuiles) et présence de la garde
// dans chaque layout, page et action de src/app/(modules)/<module>/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { MODULES_DISPONIBLES, MODULES_EN_PREPARATION, MODULES_EXTERNES, MODULES_RUBRIQUES, RUBRIQUES_OFFICIELLES, briquesOuvertes, lienExterne, moduleActif, rubriquesOfficielles, tuilesModules, type LigneModule } from "../../src/lib/modules-regles.ts";

const ligne = (module: string, suspendu = false, masque = false): LigneModule => ({
  module,
  disabled_at: suspendu ? "2027-01-01T00:00:00Z" : null,
  hidden_at: masque ? "2027-01-01T00:00:00Z" : null,
  modules: { name: module.toUpperCase() },
});

test("module actif : activé pour le CSE et non suspendu", () => {
  assert.equal(moduleActif([ligne("pronos")], "pronos"), true);
  assert.equal(moduleActif([ligne("pronos", true)], "pronos"), false, "suspendu");
  assert.equal(moduleActif([ligne("kollex")], "pronos"), false, "autre module");
  assert.equal(moduleActif([], "pronos"), false, "aucun module");
});

test("briques (migration 43) : masquée par l'admin = inactive ; la page admin liste les briques ouvertes seulement", () => {
  const lignes = [ligne("pronos", false, true), ligne("jargo"), ligne("idees", true), ligne("elus", true, true)];
  assert.equal(moduleActif(lignes, "pronos"), false, "masquée");
  assert.deepEqual(tuilesModules(lignes, "demo-a").map((t) => t.code), ["jargo"], "masquée : pas de tuile");
  assert.deepEqual(briquesOuvertes(lignes), [
    { code: "jargo", nom: "JARGO", visible: true },
    { code: "pronos", nom: "PRONOS", visible: false },
  ]);
});

const PRONOS = { code: "pronos", nom: "PRONOS", href: "/pronos", externe: false } as const;
const JARGO = { code: "jargo", nom: "JARGO", href: "/jargo", externe: false } as const;
const SONDAGES = { code: "sondages", nom: "SONDAGES", href: "/sondages", externe: false } as const;
const ANNONCES = { code: "annonces", nom: "ANNONCES", href: "/annonces", externe: false } as const;
const IDEES = { code: "idees", nom: "IDEES", href: "/idees", externe: false } as const;
const KOLLEX = { code: "kollex", nom: "KOLLEX", href: "https://demo-a.kollex.fr", externe: true } as const;

test("tuiles : modules actifs qui ont une page ou un site, dans l'ordre", () => {
  assert.deepEqual(tuilesModules([ligne("pronos")], "demo-a"), [PRONOS]);
  assert.deepEqual(tuilesModules([ligne("pronos", true)], "demo-a"), [], "suspendu : pas de tuile");
  assert.deepEqual(tuilesModules([], "demo-a"), [], "aucun module : aucune tuile");
  assert.deepEqual(tuilesModules([ligne("inconnu")], "demo-a"), [], "module sans page ni site : pas de tuile");
  assert.deepEqual(tuilesModules([ligne("jargo"), ligne("pronos")], "demo-a"), [PRONOS, JARGO], "jargo (J1) : tuile après PRONOS");
  assert.deepEqual(tuilesModules([ligne("sondages"), ligne("jargo"), ligne("pronos")], "demo-a"), [PRONOS, JARGO, SONDAGES], "sondages (migration 28) : tuile après Jargo");
  assert.deepEqual(tuilesModules([ligne("annonces"), ligne("sondages"), ligne("pronos")], "demo-a"), [PRONOS, SONDAGES, ANNONCES], "annonces (migration 29) : tuile après Sondages");
  assert.deepEqual(tuilesModules([ligne("idees"), ligne("jargo"), ligne("pronos")], "demo-a"), [PRONOS, JARGO, IDEES], "boîte à idées (migration 27) : tuile après JARGO");
  assert.deepEqual(tuilesModules([ligne("idees", true)], "demo-a"), [], "boîte à idées suspendue : pas de tuile");
});

test("Mes avantages (migration 26) : rubrique du CSE, jamais une tuile parmi les applications", () => {
  assert.deepEqual([...MODULES_RUBRIQUES], ["avantages", "elus", "reunions", "droits"]);
  assert.ok(!(MODULES_DISPONIBLES as readonly string[]).includes("avantages"));
  assert.deepEqual(tuilesModules([ligne("avantages")], "demo-a"), [], "avantages seul : aucune tuile");
  assert.deepEqual(tuilesModules([ligne("avantages"), ligne("pronos")], "demo-a"), [PRONOS], "avantages + PRONOS : la seule tuile est PRONOS");
});

test("tuile Kollex : sous-domaine Kollex du CSE, en première position, seulement si activé", () => {
  assert.deepEqual(MODULES_EXTERNES, { kollex: "kollex.fr" });
  assert.equal(lienExterne("kollex", "demo-a"), "https://demo-a.kollex.fr", "demo-a → demo-a.kollex.fr, sans paramètre");
  assert.equal(lienExterne("kollex", "cse-b"), "https://cse-b.kollex.fr");
  for (const mauvais of ["", "a", "Demo", "x.evil.com", "demo/a", "demo?a=1", "demo@evil", "a".repeat(41)]) {
    assert.equal(lienExterne("kollex", mauvais), null, `sous-domaine refusé : « ${mauvais} »`);
  }
  assert.deepEqual(tuilesModules([ligne("kollex")], "x.evil.com"), [], "sous-domaine douteux : pas de tuile");
  assert.deepEqual(tuilesModules([ligne("kollex")], "demo-a"), [KOLLEX]);
  assert.deepEqual(tuilesModules([ligne("jargo"), ligne("pronos"), ligne("kollex")], "demo-a"), [KOLLEX, PRONOS, JARGO], "Kollex en premier");
  assert.deepEqual(tuilesModules([ligne("kollex", true), ligne("pronos")], "demo-a"), [PRONOS], "kollex suspendu : pas de tuile");
  assert.deepEqual(tuilesModules([ligne("pronos")], "demo-a"), [PRONOS], "kollex non activé : pas de tuile");
});

test("tuile Kollex : nouvel onglet, sans opener ni referrer", () => {
  const t = readFileSync(join("src", "components", "accueil", "carte-application.tsx"), "utf8");
  assert.match(t, /target="_blank"\s+rel="noopener noreferrer"/);
});

test("garde : le layout, chaque page et chaque action d'un module la vérifient, avec SON code", () => {
  const fichiers = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? fichiers(join(dir, f)) : [join(dir, f)]));
  const racine = join("src", "app", "(modules)");
  const dossiers = readdirSync(racine).filter((d) => statSync(join(racine, d)).isDirectory());
  // Chaque dossier de module est un module connu, et chaque module disponible a son dossier.
  assert.deepEqual([...dossiers].sort(), [...MODULES_DISPONIBLES, ...MODULES_RUBRIQUES, ...MODULES_EN_PREPARATION].sort());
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

test("accueil (D1) : chaque application qui peut avoir une tuile a sa charte (phrase, pictogramme, couleur)", () => {
  const charte = readFileSync("src/components/accueil/charte-applications.tsx", "utf8");
  for (const code of [...Object.keys(MODULES_EXTERNES), ...MODULES_DISPONIBLES]) {
    const bloc = new RegExp(`\\n  ${code}: \\{[^}]*description: "[^"]+"[^}]*Icone: \\w+[^}]*from-mod-${code} to-mod-${code}-2 text-mod-${code}-on`);
    assert.match(charte, bloc, `charte de « ${code} »`);
  }
});

test("Votre CSE (migrations 31, 33 et 34) : rubriques officielles, jamais une tuile, activées une par une", () => {
  assert.deepEqual([...RUBRIQUES_OFFICIELLES], ["elus", "reunions", "droits"]);
  for (const code of RUBRIQUES_OFFICIELLES) {
    assert.ok((MODULES_RUBRIQUES as readonly string[]).includes(code), `${code} : rubrique (page gardée, pas de tuile)`);
    assert.ok(!(MODULES_DISPONIBLES as readonly string[]).includes(code), `${code} : pas parmi les applications`);
  }
  assert.deepEqual(tuilesModules([ligne("elus")], "demo-a"), [], "elus seul : aucune tuile");
  assert.deepEqual(rubriquesOfficielles([ligne("elus"), ligne("pronos"), ligne("avantages")]), ["elus"], "seules les rubriques officielles");
  assert.deepEqual(rubriquesOfficielles([ligne("elus", true)]), [], "suspendue : absente");
  assert.deepEqual(tuilesModules([ligne("reunions")], "demo-a"), [], "comptes rendus seuls : aucune tuile");
  assert.deepEqual(rubriquesOfficielles([ligne("reunions"), ligne("elus")]), ["elus", "reunions"], "ordre fixe : Vos élus puis Comptes rendus");
  assert.deepEqual(rubriquesOfficielles([ligne("reunions"), ligne("elus", true)]), ["reunions"], "une par une");
  assert.deepEqual(rubriquesOfficielles([ligne("droits"), ligne("reunions"), ligne("elus")]), ["elus", "reunions", "droits"], "Vos droits en dernier");
  assert.deepEqual(rubriquesOfficielles([]), [], "aucune : la section n'apparaît pas");
  const charte = readFileSync("src/components/accueil/votre-cse.tsx", "utf8");
  for (const code of RUBRIQUES_OFFICIELLES) {
    assert.match(charte, new RegExp(`\\n  ${code}: \\{ nom: "[^"]+", description: "[^"]+", href: "/${code}", Icone: \\w+ \\}`), `charte de « ${code} »`);
  }
});
