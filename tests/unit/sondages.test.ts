// Sondages et votes (migration 28) : lecture de get_polls, saisie de l'admin, dates de fin,
// pourcentages, ordre de l'écran salarié. La base revérifie tout : supabase/tests/81_sondages.test.sql.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dernierJour,
  enTete,
  jourLong,
  lireSondages,
  messageErreur,
  phraseEtat,
  phraseVotants,
  pourcentage,
  raisonResultatsCaches,
  trierSondages,
  validerSondage,
  type Sondage,
} from "../../src/lib/sondages-regles.ts";

const brut = {
  id: "11111111-1111-4111-8111-111111111111",
  question: "Quelle sortie ?",
  description: null,
  multiple: false,
  results_visibility: "apres_vote",
  closes_at: "2026-12-12T23:00:00+00:00", // minuit à Paris le 13 : dernier jour le 12
  closed_at: null,
  created_at: "2026-12-09T10:00:00+00:00",
  open: true,
  voters: 3,
  my_votes: ["a"],
  results_visible: true,
  options: [
    { id: "a", label: "Bowling", votes: 2 },
    { id: "b", label: "Karting", votes: 1 },
  ],
};

test("get_polls : forme attendue lue, sinon null", () => {
  const s = lireSondages([brut]);
  assert.ok(s);
  assert.equal(s[0].question, "Quelle sortie ?");
  assert.deepEqual(s[0].options.map((o) => o.votes), [2, 1]);
  const caches = lireSondages([{ ...brut, results_visible: false, options: [{ id: "a", label: "Bowling", votes: null }, { id: "b", label: "K", votes: null }] }]);
  assert.deepEqual(caches?.[0].options.map((o) => o.votes), [null, null], "totaux cachés : null");
  assert.equal(lireSondages(null), null);
  assert.equal(lireSondages([{ ...brut, results_visibility: "autre" }]), null);
  assert.equal(lireSondages([{ ...brut, options: [{ id: 1 }] }]), null);
  assert.deepEqual(lireSondages([]), []);
});

const base = { question: " Quelle sortie ? ", description: "  ", choix: [" Bowling ", "", "Karting"], multiple: null, resultats: "apres_vote", finLe: "" };

test("saisie valide : textes nettoyés, lignes vides ignorées, date facultative", () => {
  assert.deepEqual(validerSondage(base), {
    ok: true,
    valeur: { question: "Quelle sortie ?", description: null, choix: ["Bowling", "Karting"], multiple: false, resultats: "apres_vote", finLe: null },
  });
  const r = validerSondage({ ...base, multiple: "on", resultats: "a_la_cloture", finLe: "2026-12-20" });
  assert.ok(r.ok);
  assert.equal(r.valeur.multiple, true);
  assert.equal(r.valeur.resultats, "a_la_cloture");
  assert.equal(r.valeur.finLe, "2026-12-20");
  const inconnu = validerSondage({ ...base, resultats: "n'importe" });
  assert.equal(inconnu.ok && inconnu.valeur.resultats, "apres_vote", "réglage inconnu : après le vote");
});

test("saisie refusée : question, nombre et longueur des choix, doublons, date", () => {
  const erreur = (c: Partial<typeof base> & { choix?: string[] }) => {
    const r = validerSondage({ ...base, ...c });
    return r.ok ? null : r.erreur;
  };
  assert.equal(erreur({ question: "  " }), "Écrivez la question du sondage.");
  assert.equal(erreur({ question: "q".repeat(201) }), "La question ne doit pas dépasser 200 caractères.");
  assert.equal(erreur({ choix: ["Seul", " "] }), "Proposez au moins 2 choix.");
  assert.equal(erreur({ choix: Array.from({ length: 11 }, (_, i) => `C${i}`) }), "Proposez 10 choix au plus.");
  assert.equal(erreur({ choix: ["A", "x".repeat(121)] }), "Un choix ne doit pas dépasser 120 caractères.");
  assert.equal(erreur({ choix: ["Bowling", "BOWLING"] }), "Deux choix sont identiques.");
  assert.equal(erreur({ finLe: "20/12/2026" }), "Date de fin invalide.");
  assert.equal(erreur({ description: "d".repeat(1001) }), "La précision ne doit pas dépasser 1000 caractères.");
});

test("date de fin : dernier jour (Paris) d'après closes_at, phrase d'état", () => {
  assert.equal(dernierJour(null), null);
  assert.equal(dernierJour("2026-12-12T23:00:00+00:00"), "2026-12-12", "hiver : minuit à Paris = 23 h UTC");
  assert.equal(dernierJour("2027-07-14T22:00:00+00:00"), "2027-07-14", "été : minuit à Paris = 22 h UTC");
  const maintenant = new Date("2026-12-09T10:00:00Z");
  assert.equal(jourLong("2026-12-12", maintenant), "samedi 12 décembre");
  assert.equal(jourLong("2027-01-08", maintenant), "vendredi 8 janvier 2027");
  assert.equal(phraseEtat({ open: true, closes_at: "2026-12-12T23:00:00+00:00" }, maintenant), "Vote jusqu'au samedi 12 décembre inclus");
  assert.equal(phraseEtat({ open: true, closes_at: "2026-12-09T23:00:00+00:00" }, maintenant), "Dernier jour pour voter");
  assert.equal(phraseEtat({ open: true, closes_at: null }, maintenant), "Ouvert");
  assert.equal(phraseEtat({ open: false, closes_at: null }, maintenant), "Sondage clos");
});

test("résultats : pourcentage des votants, choix en tête, votants", () => {
  assert.equal(pourcentage(2, 3), 67);
  assert.equal(pourcentage(0, 3), 0);
  assert.equal(pourcentage(null, 3), 0);
  assert.equal(pourcentage(2, 0), 0);
  assert.deepEqual(enTete([{ id: "a", label: "A", votes: 2 }, { id: "b", label: "B", votes: 2 }, { id: "c", label: "C", votes: 1 }]), ["a", "b"]);
  assert.deepEqual(enTete([{ id: "a", label: "A", votes: 0 }]), [], "aucune voix : personne en tête");
  assert.deepEqual(enTete([{ id: "a", label: "A", votes: null }]), [], "totaux cachés : personne en tête");
  assert.equal(phraseVotants(0), "Aucun vote pour l'instant");
  assert.equal(phraseVotants(1), "1 votant");
  assert.equal(phraseVotants(12), "12 votants");
});

test("résultats cachés : la raison dépend du réglage", () => {
  assert.equal(raisonResultatsCaches({ results_visible: true, results_visibility: "a_la_cloture" }), null);
  assert.equal(raisonResultatsCaches({ results_visible: false, results_visibility: "apres_vote" }), "Votez pour voir les résultats.");
  assert.equal(raisonResultatsCaches({ results_visible: false, results_visibility: "a_la_cloture" }), "Les résultats seront affichés à la clôture du sondage.");
});

test("écran salarié : à voter, déjà votés, terminés", () => {
  const s = lireSondages([brut])![0];
  const aVoter: Sondage = { ...s, id: "1", my_votes: [] };
  const vote: Sondage = { ...s, id: "2" };
  const clos: Sondage = { ...s, id: "3", open: false, my_votes: [] };
  const r = trierSondages([clos, vote, aVoter]);
  assert.deepEqual([r.aVoter, r.votes, r.clos].map((g) => g.map((x) => x.id)), [["1"], ["2"], ["3"]]);
});

test("erreurs : messages des fonctions de sondages affichés, les autres masqués", () => {
  assert.equal(messageErreur({ code: "P0001", message: "Ce sondage est clos." }), "Ce sondage est clos.");
  assert.equal(messageErreur({ code: "42501", message: "Action réservée aux admins du CSE." }), "Action réservée aux admins du CSE.");
  assert.equal(messageErreur({ code: "XX000", message: "détail interne" }), "Action impossible pour le moment. Réessayez.");
  assert.equal(messageErreur(undefined), "Action impossible pour le moment. Réessayez.");
});
