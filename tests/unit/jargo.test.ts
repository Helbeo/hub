// JARGO (J1) : règles d'affichage (saisie, clavier, couleurs, partage, messages).
// Le serveur reste seul juge du mot et des couleurs : supabase/tests/70_jargo.test.sql.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLAVIER,
  calculerStats,
  couleurs,
  couleursClavier,
  lireEtat,
  formaterJour,
  lettreDeTouche,
  lireParties,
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

const jourEnCours = (day: string): EtatJargo => ({ day, length: 5, max_attempts: 6, status: "en_cours", guesses: [], solution: null });
const gagnee = (day: string, attempts: number) => ({ day, status: "gagnee" as const, attempts });
const perdue = (day: string) => ({ day, status: "perdue" as const, attempts: 6 });

test("stats : aucune partie → tout à zéro", () => {
  const s = calculerStats([], jourEnCours("2026-12-06"));
  assert.deepEqual(s, { parties: 0, victoires: 0, pourcentage: 0, serieActuelle: 0, meilleureSerie: 0, repartition: [0, 0, 0, 0, 0, 0], echecs: 0 });
});

test("stats : parties, %, répartition, échecs ; la partie en cours ne compte pas", () => {
  const s = calculerStats(
    [gagnee("2026-12-01", 3), perdue("2026-12-02"), gagnee("2026-12-03", 3), { day: "2026-12-06", status: "en_cours", attempts: 2 }],
    jourEnCours("2026-12-06"),
  );
  assert.equal(s.parties, 3);
  assert.equal(s.victoires, 2);
  assert.equal(s.pourcentage, 67);
  assert.deepEqual(s.repartition, [0, 0, 2, 0, 0, 0]);
  assert.equal(s.echecs, 1);
});

test("stats : séries (jours qui se suivent ; défaite ou jour manqué coupe)", () => {
  const parties = [gagnee("2026-12-01", 2), gagnee("2026-12-02", 4), gagnee("2026-12-03", 1), perdue("2026-12-04"), gagnee("2026-12-05", 5)];
  const s = calculerStats(parties, jourEnCours("2026-12-06"));
  assert.equal(s.meilleureSerie, 3);
  assert.equal(s.serieActuelle, 1, "victoire d'hier, partie du jour pas finie : la série tient");
  assert.equal(calculerStats(parties, jourEnCours("2026-12-07")).serieActuelle, 0, "un jour manqué coupe la série");
  const trou = calculerStats([gagnee("2026-12-01", 2), gagnee("2026-12-03", 2)], jourEnCours("2026-12-03"));
  assert.equal(trou.meilleureSerie, 1);
});

test("stats : la partie du jour vue par l'écran remplace la ligne lue en base", () => {
  const jour: EtatJargo = {
    day: "2026-12-06",
    length: 5,
    max_attempts: 6,
    status: "gagne",
    guesses: [{ word: "POCHE", pattern: "00200" }, { word: "FRUIT", pattern: "22222" }],
    solution: "FRUIT",
  };
  const s = calculerStats([gagnee("2026-12-05", 3), { day: "2026-12-06", status: "en_cours", attempts: 1 }], jour);
  assert.equal(s.parties, 2);
  assert.equal(s.serieActuelle, 2);
  assert.deepEqual(s.repartition, [0, 1, 1, 0, 0, 0]);
  const perduJour = calculerStats([gagnee("2026-12-05", 3)], { ...jour, status: "perdu", solution: "ARBRE" });
  assert.equal(perduJour.serieActuelle, 0);
  assert.equal(perduJour.echecs, 1);
});

test("lecture des parties : forme inattendue ignorée", () => {
  assert.deepEqual(lireParties(null), []);
  assert.deepEqual(lireParties([{ day: "2026-12-01", status: "gagnee", attempts: 2 }, { day: 1 }, { day: "x", status: "autre", attempts: 1 }]), [
    gagnee("2026-12-01", 2),
  ]);
});
