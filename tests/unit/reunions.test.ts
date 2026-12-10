// Rubrique « Comptes rendus » (migration 33) : règles du formulaire (mêmes que la base),
// recherche et filtres de la bibliothèque, tri et regroupement par année.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  anneesDisponibles,
  filtrerComptesRendus,
  lireFiltres,
  parAnnee,
  trierComptesRendus,
  validerCompteRendu,
  type CompteRendu,
} from "../../src/lib/reunions-regles.ts";

const AUJOURDHUI = "2026-12-10";
const S = { titre: "Réunion de janvier", date: "2026-01-15", type: "ordinaire", resume: "" };
const erreur = (c: Partial<typeof S>, pdf = true) => {
  const r = validerCompteRendu({ ...S, ...c }, pdf, AUJOURDHUI);
  return r.ok ? null : r.erreur;
};

test("compte rendu : valeurs nettoyées, résumé vide → null", () => {
  assert.deepEqual(validerCompteRendu({ ...S, titre: "  Réunion de janvier ", resume: " Budget voté.\r\nMutuelle. " }, false, AUJOURDHUI), {
    ok: true,
    valeur: { titre: "Réunion de janvier", date: "2026-01-15", type: "ordinaire", resume: "Budget voté.\nMutuelle." },
  });
  assert.deepEqual(validerCompteRendu(S, true, AUJOURDHUI), { ok: true, valeur: { titre: "Réunion de janvier", date: "2026-01-15", type: "ordinaire", resume: null } });
});

test("compte rendu : refus (mêmes messages que la base)", () => {
  assert.equal(erreur({ titre: " " }), "Donnez un titre au compte rendu.");
  assert.equal(erreur({ titre: "x".repeat(121) }), "Le titre ne doit pas dépasser 120 caractères.");
  assert.equal(erreur({ date: "" }), "Indiquez la date de la réunion.");
  assert.equal(erreur({ date: "15/01/2026" }), "Indiquez la date de la réunion.");
  assert.equal(erreur({ date: "2028-01-01" }), "Date de réunion invalide.");
  assert.equal(erreur({ type: "secret" }), "Choisissez le type de réunion.");
  assert.equal(erreur({ type: "toString" }), "Choisissez le type de réunion.");
  assert.equal(erreur({ resume: "x".repeat(5001) }), "Le résumé ne doit pas dépasser 5000 caractères.");
  assert.equal(erreur({}, false), "Ajoutez le PDF du compte rendu ou un résumé.");
  assert.equal(erreur({ resume: "Ordre du jour" }, false), null);
});

const cr = (id: string, title: string, meeting_date: string, kind: CompteRendu["kind"] = "ordinaire", summary: string | null = null): CompteRendu => ({
  id,
  title,
  meeting_date,
  kind,
  summary,
  file_path: null,
});
const LISTE = [
  cr("1", "Réunion de janvier", "2026-01-15", "ordinaire", "Budget des activités sociales voté."),
  cr("2", "CSSCT du printemps", "2026-04-02", "cssct", "Télétravail et sécurité des entrepôts."),
  cr("3", "Réunion extraordinaire", "2025-11-20", "extraordinaire", "Réorganisation du service Élévation."),
  cr("4", "Bilan de l'année", "2025-12-18"),
];

test("filtres : lus depuis l'adresse, valeurs inconnues ignorées", () => {
  assert.deepEqual(lireFiltres({ q: "  mutuelle ", type: "cssct", annee: "2026" }), { q: "mutuelle", type: "cssct", annee: "2026" });
  assert.deepEqual(lireFiltres({ q: ["a", "b"], type: "constructor", annee: "26" }), { q: "a", type: null, annee: null });
  assert.equal(lireFiltres({ q: "x".repeat(300) }).q.length, 100);
  assert.deepEqual(lireFiltres({}), { q: "", type: null, annee: null });
});

test("recherche : titre et résumé, tous les mots, sans accents ni majuscules", () => {
  const ids = (q: string, type: CompteRendu["kind"] | null = null, annee: string | null = null) => filtrerComptesRendus(LISTE, { q, type, annee }).map((c) => c.id);
  assert.deepEqual(ids(""), ["1", "2", "3", "4"]);
  assert.deepEqual(ids("teletravail"), ["2"]);
  assert.deepEqual(ids("ELEVATION"), ["3"]);
  assert.deepEqual(ids("réunion budget"), ["1"]);
  assert.deepEqual(ids("réunion"), ["1", "3"]);
  assert.deepEqual(ids("", "cssct"), ["2"]);
  assert.deepEqual(ids("", null, "2025"), ["3", "4"]);
  assert.deepEqual(ids("bilan", null, "2026"), []);
});

test("bibliothèque : plus récent d'abord, années disponibles, regroupement par année", () => {
  const triee = trierComptesRendus(LISTE);
  assert.deepEqual(triee.map((c) => c.id), ["2", "1", "4", "3"]);
  assert.deepEqual(anneesDisponibles(LISTE), ["2026", "2025"]);
  assert.deepEqual(
    parAnnee(triee).map((g) => [g.annee, g.comptesRendus.map((c) => c.id)]),
    [
      ["2026", ["2", "1"]],
      ["2025", ["4", "3"]],
    ],
  );
});
