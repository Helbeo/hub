// Rubrique « Vos droits » (migration 34) : règles du formulaire (mêmes que la base),
// recherche et filtre par thème, regroupement par thème dans l'ordre fixe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { filtrerFiches, lireFiltresDroits, parTheme, themesDisponibles, validerFiche, type Fiche } from "../../src/lib/droits-regles.ts";

const S = { theme: "mutuelle", question: "Comment ajouter mon conjoint ?", reponse: "" };
const erreur = (c: Partial<typeof S>, pdf = true) => {
  const r = validerFiche({ ...S, ...c }, pdf);
  return r.ok ? null : r.erreur;
};

test("fiche : valeurs nettoyées, réponse vide → null", () => {
  assert.deepEqual(validerFiche({ ...S, question: "  Comment ajouter mon conjoint ? ", reponse: " Envoyez le formulaire.\r\nSous 30 jours. " }, false), {
    ok: true,
    valeur: { theme: "mutuelle", question: "Comment ajouter mon conjoint ?", reponse: "Envoyez le formulaire.\nSous 30 jours." },
  });
  assert.deepEqual(validerFiche(S, true), { ok: true, valeur: { theme: "mutuelle", question: "Comment ajouter mon conjoint ?", reponse: null } });
});

test("fiche : refus (mêmes messages que la base)", () => {
  assert.equal(erreur({ theme: "secret" }), "Choisissez un thème.");
  assert.equal(erreur({ theme: "hasOwnProperty" }), "Choisissez un thème.");
  assert.equal(erreur({ question: " " }), "Écrivez la question ou le titre du document.");
  assert.equal(erreur({ question: "x".repeat(201) }), "La question ne doit pas dépasser 200 caractères.");
  assert.equal(erreur({ reponse: "x".repeat(8001) }), "La réponse ne doit pas dépasser 8000 caractères.");
  assert.equal(erreur({}, false), "Écrivez la réponse ou ajoutez un document PDF.");
  assert.equal(erreur({ reponse: "Oui." }, false), null);
});

const f = (id: string, topic: Fiche["topic"], title: string, body: string | null = null): Fiche => ({ id, topic, title, body, file_path: null });
const LISTE = [
  f("1", "conges", "Enfant malade : combien de jours ?", "Trois jours par an, cinq pour un enfant de moins d'un an."),
  f("2", "mutuelle", "Comment ajouter mon conjoint ?", "Envoyez le formulaire à la mutuelle."),
  f("3", "accords", "Accord télétravail 2026"),
  f("4", "conges", "Combien de RTT ?", "Dix jours par an."),
];

test("filtres : lus depuis l'adresse, valeurs inconnues ignorées", () => {
  assert.deepEqual(lireFiltresDroits({ q: " rtt ", theme: "conges" }), { q: "rtt", theme: "conges" });
  assert.deepEqual(lireFiltresDroits({ q: ["a", "b"], theme: "constructor" }), { q: "a", theme: null });
  assert.equal(lireFiltresDroits({ q: "x".repeat(300) }).q.length, 100);
});

test("recherche : question et réponse, tous les mots, sans accents ni majuscules", () => {
  const ids = (q: string, theme: Fiche["topic"] | null = null) => filtrerFiches(LISTE, { q, theme }).map((x) => x.id);
  assert.deepEqual(ids(""), ["1", "2", "3", "4"]);
  assert.deepEqual(ids("teletravail"), ["3"]);
  assert.deepEqual(ids("enfant jours"), ["1"]);
  assert.deepEqual(ids("par an"), ["1", "4"]);
  assert.deepEqual(ids("", "conges"), ["1", "4"]);
  assert.deepEqual(ids("mutuelle", "conges"), []);
});

test("thèmes : ordre fixe, vides absents, fiches par question", () => {
  assert.deepEqual(
    parTheme(LISTE).map((g) => [g.theme, g.fiches.map((x) => x.id)]),
    [
      ["mutuelle", ["2"]],
      ["conges", ["4", "1"]],
      ["accords", ["3"]],
    ],
  );
  assert.deepEqual(themesDisponibles(LISTE), ["mutuelle", "conges", "accords"]);
});
