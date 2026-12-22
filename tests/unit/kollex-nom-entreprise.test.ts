// Kollex : nom de l'entreprise sur le booster et le dos de carte.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LONGUEUR_MAX, composerNom, largeur, nomAffiche } from "../../src/lib/kollex/nom-entreprise.ts";

const CADRE = { largeur: 372, hauteur: 120, tailleMax: 100 };

test("nom affiché : majuscules, sans « CSE » devant", () => {
  assert.equal(nomAffiche("CSE Lefort & Fils"), "LEFORT & FILS");
  assert.equal(nomAffiche("  CSE   de Novéa "), "NOVÉA");
  assert.equal(nomAffiche("CSE d'Hydro Sud"), "HYDRO SUD");
  assert.equal(nomAffiche("CSE des Transports"), "TRANSPORTS");
  assert.equal(nomAffiche("Descamps"), "DESCAMPS");
  assert.equal(nomAffiche("CSE Descamps"), "DESCAMPS");
  assert.equal(nomAffiche("CSE"), "CSE");
});

test("nom trop long : coupé avec des points de suspension", () => {
  const n = nomAffiche("A".repeat(120));
  assert.equal(n.length, LONGUEUR_MAX);
  assert.ok(n.endsWith("…"));
});

test("le nom tient toujours dans son cadre, sans perdre de mot", () => {
  for (const nom of ["IRP", "Bressia", "Électrotechnique", "Saint-Gobain", "Mutuelle des Transports de Bretagne", "Caisse - Loire", "A".repeat(120), "株式会社", "W ".repeat(60)]) {
    const c = composerNom(nom, CADRE);
    assert.ok(c.lignes.length >= 1 && c.lignes.length <= 3, nom);
    assert.ok(c.taille > 0 && c.taille <= CADRE.tailleMax, nom);
    assert.ok(c.hauteur <= CADRE.hauteur + 0.01, nom);
    for (const l of c.lignes) assert.ok(largeur(l) * c.taille <= CADRE.largeur + 0.01, `${nom} : ${l}`);
    assert.equal(c.lignes.join("").replace(/ /g, ""), nomAffiche(nom).replace(/ /g, ""), nom);
  }
});

test("un nom court reste sur une ligne, un nom long passe sur trois", () => {
  assert.deepEqual(composerNom("Bressia", CADRE).lignes, ["BRESSIA"]);
  assert.deepEqual(composerNom("Mutuelle des Transports de Bretagne", CADRE).lignes, ["MUTUELLE DES", "TRANSPORTS", "DE BRETAGNE"]);
});
