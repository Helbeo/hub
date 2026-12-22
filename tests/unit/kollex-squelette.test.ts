// Retour de recette K7 (22/12/2026) : à l'ouverture de Kollex s'affichait la silhouette de
// JARGO (grille et clavier). Les écrans de Kollex utilisent la leur (forme « kollex ») ou
// la forme générique, jamais celle de JARGO.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const fichiers = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? fichiers(join(dir, f)) : [join(dir, f)]));

test("Kollex : aucune silhouette de chargement de JARGO", () => {
  const fautifs = fichiers("src/app/(modules)/kollex").filter((f) => /forme="jeu"/.test(readFileSync(f, "utf8")));
  assert.deepEqual(fautifs, []);
  const accueil = readFileSync("src/app/(modules)/kollex/(joueur)/layout.tsx", "utf8");
  assert.match(accueil, /forme="kollex"/);
});
