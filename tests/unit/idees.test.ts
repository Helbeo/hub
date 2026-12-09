// Boîte à idées (migration 27) : règles de l'écran (lecture des réponses de la base, tri,
// saisie), sans Next ni Supabase.
import { test } from "node:test";
import assert from "node:assert/strict";
import { libelleSoutiens, lireIdee, lireListe, soutienFerme, trier, verifierIdee, type Idee } from "../../src/lib/idees-regles.ts";

const ID = "11111111-1111-4111-8111-111111111111";
const brute = { id: ID, title: "Baby-foot", description: null, status: "nouvelle", response: null, status_at: null,
  created_at: "2026-12-09T10:00:00Z", author: "Membre", mine: false, votes: 2, voted: true };

test("lecture d'une idée renvoyée par la base", () => {
  assert.deepEqual(lireIdee(brute), brute);
  assert.equal(lireIdee({ ...brute, id: "pas-un-uuid" }), null, "id invalide");
  assert.equal(lireIdee({ ...brute, status: "bof" }), null, "statut inconnu");
  assert.equal(lireIdee(null), null);
  assert.equal(lireIdee({ ...brute, votes: -3 })?.votes, 0, "total négatif ramené à 0");
  assert.equal(lireIdee({ ...brute, mine: "true" })?.mine, false, "booléens stricts");
  assert.equal(lireIdee({ ...brute, author: null })?.author, null, "ancien membre : sans nom");
});

test("lecture de la liste : is_admin strict, idées mal formées écartées", () => {
  assert.deepEqual(lireListe({ is_admin: true, ideas: [brute, { id: 1 }] }), { estAdmin: true, idees: [brute] });
  assert.equal(lireListe({ is_admin: "true", ideas: [] })?.estAdmin, false);
  assert.equal(lireListe({ ideas: "x" }), null);
});

const idee = (id: string, votes: number, jour: number, status: Idee["status"] = "nouvelle"): Idee =>
  ({ ...(brute as Idee), id, votes, status, created_at: `2026-12-${String(jour).padStart(2, "0")}T10:00:00Z` });

test("tri : plus soutenues (idées closes à la fin) ou plus récentes", () => {
  const liste = [idee("a", 1, 1), idee("b", 5, 2), idee("c", 5, 3), idee("d", 9, 4, "realisee"), idee("e", 0, 5)];
  assert.deepEqual(trier(liste, "soutiens").map((i) => i.id), ["c", "b", "a", "e", "d"]);
  assert.deepEqual(trier(liste, "recentes").map((i) => i.id), ["e", "d", "c", "b", "a"]);
  assert.deepEqual(liste.map((i) => i.id), ["a", "b", "c", "d", "e"], "liste d'origine intacte");
});

test("soutiens fermés : réalisée ou non retenue (même règle que idees.set_vote)", () => {
  assert.deepEqual(["nouvelle", "a_l_etude", "retenue", "realisee", "non_retenue"].map((s) => soutienFerme(s as Idee["status"])),
    [false, false, false, true, true]);
});

test("saisie d'une idée : nettoyée et bornée comme dans la base", () => {
  assert.deepEqual(verifierIdee("  Baby-foot  ", "  "), { titre: "Baby-foot", description: null });
  assert.deepEqual(verifierIdee("Abc", " Détail "), { titre: "Abc", description: "Détail" });
  assert.ok("erreur" in verifierIdee("ab", ""));
  assert.ok("erreur" in verifierIdee("x".repeat(121), ""));
  assert.ok("erreur" in verifierIdee("Titre", "x".repeat(1001)));
  assert.ok("erreur" in verifierIdee(undefined, undefined));
});

test("libellé des soutiens", () => {
  assert.equal(libelleSoutiens(0), "Aucun soutien");
  assert.equal(libelleSoutiens(1), "1 soutien");
  assert.equal(libelleSoutiens(12), "12 soutiens");
});
