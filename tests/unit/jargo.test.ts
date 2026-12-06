// JARGO (J1) : règles d'affichage (saisie, clavier, couleurs, partage, messages).
// Le serveur reste seul juge du mot et des couleurs : supabase/tests/70_jargo.test.sql.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLAVIER,
  couleurs,
  couleursClavier,
  lireEtat,
  formaterJour,
  lettreDeTouche,
  messageErreur,
  normaliser,
  resultatAPartager,
  type EtatJargo,
} from "../../src/lib/jargo-regles.ts";

test("saisie : même règle que jargo_private.normalize (accents, œ, majuscules)", () => {
  assert.equal(normaliser("  éLève "), "ELEVE");
  assert.equal(normaliser("cœur"), "COEUR");
  assert.equal(normaliser("Ça"), "CA");
});

test("clavier physique : lettres seulement, accents retirés", () => {
  assert.equal(lettreDeTouche("a"), "A");
  assert.equal(lettreDeTouche("é"), "E");
  assert.equal(lettreDeTouche("Enter"), null);
  assert.equal(lettreDeTouche("1"), null);
  assert.equal(lettreDeTouche("œ"), null, "œ donne deux lettres : ignoré");
});

test("clavier AZERTY : 26 lettres, une fois chacune, plus Entrée et Effacer", () => {
  const touches = CLAVIER.flat();
  const lettres = touches.filter((t) => t.length === 1);
  assert.equal(new Set(lettres).size, 26);
  assert.deepEqual(touches.filter((t) => t.length > 1), ["Entrée", "Effacer"]);
  assert.deepEqual(CLAVIER[0].slice(0, 6), ["A", "Z", "E", "R", "T", "Y"]);
});

test("couleurs : 2 bien, 1 mal, 0 absente ; clavier = meilleure couleur connue", () => {
  assert.deepEqual(couleurs("21000"), ["bien", "mal", "absente", "absente", "absente"]);
  const c = couleursClavier([
    { word: "CABLE", pattern: "10000" },
    { word: "CRIME", pattern: "20002" },
  ]);
  assert.equal(c.get("C"), "bien", "mal placée puis bien placée → bien");
  assert.equal(c.get("A"), "absente");
  assert.equal(c.get("E"), "bien");
  assert.equal(c.get("Z"), undefined);
});

const etat: EtatJargo = {
  day: "2026-12-06",
  length: 5,
  max_attempts: 6,
  status: "gagne",
  guesses: [
    { word: "CABLE", pattern: "02222" },
    { word: "TABLE", pattern: "22222" },
  ],
  solution: "TABLE",
};

test("résultat à partager : carrés, score, jamais le mot", () => {
  const r = resultatAPartager(etat);
  assert.equal(r, "JARGO 06/12/2026 2/6\n⬛🟩🟩🟩🟩\n🟩🟩🟩🟩🟩");
  assert.ok(!r.includes("TABLE"));
  assert.match(resultatAPartager({ ...etat, status: "perdu" }), /X\/6/);
  assert.equal(formaterJour("2026-12-06"), "06/12/2026");
});

test("messages : clés fixes de la base, sinon message neutre", () => {
  assert.equal(messageErreur("Mot inconnu."), "Ce mot n'est pas dans le dictionnaire.");
  assert.equal(messageErreur("Accès refusé."), "Le mot n'a pas pu être joué. Réessayez.");
  assert.equal(messageErreur(undefined), "Le mot n'a pas pu être joué. Réessayez.");
});

test("état reçu de la base : contrat du socle, forme contrôlée", () => {
  const base = {
    day: "2026-12-06", word_length: 5, max_attempts: 6, status: "gagnee", attempts: 2,
    guesses: [{ word: "CABLE", feedback: "02222" }, { word: "TABLE", feedback: "22222" }], solution: "TABLE",
  };
  assert.deepEqual(lireEtat(base), etat);
  assert.equal(lireEtat({ ...base, status: "a_jouer", guesses: [], solution: undefined })?.status, "en_cours");
  assert.equal(lireEtat({ ...base, status: "perdue" })?.status, "perdu");
  assert.equal(lireEtat({ ...base, status: "autre" }), null);
  assert.equal(lireEtat({ ...base, guesses: [{ word: "X", feedback: "abc" }] }), null);
  assert.equal(lireEtat(null), null);
});
