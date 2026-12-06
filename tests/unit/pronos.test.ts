// PRONOS (P4a, P4b) : règles d'affichage de la saisie (mêmes cas que question_closed),
// contrôle des valeurs envoyées à save_prediction, résumés et « à faire » ; révélation
// (mêmes cas que question_revealed), répartition, historique, rang.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aFaire,
  bonneReponse,
  drapeau,
  etatSaisie,
  historique,
  intitule,
  nomParticipant,
  rangCourt,
  repartition,
  revelee,
  parametresSaisie,
  resumeProno,
  trierQuestions,
  type MatchLu,
  type PronoLu,
  type QuestionLue,
} from "../../src/lib/pronos-regles.ts";

const MAINTENANT = new Date("2027-06-10T12:00:00Z");
const AVANT = "2027-06-10T11:00:00Z";
const APRES = "2027-06-11T19:00:00Z";
const ID = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";

const match = (m: Partial<MatchLu> = {}): MatchLu => ({
  kickoff_at: APRES,
  status: "prevu",
  home_score: null,
  away_score: null,
  home_label: null,
  away_label: null,
  stage: { name: "Groupes" },
  home: { name: "France", flag: "fr" },
  away: { name: "Espagne", flag: "es" },
  ...m,
});

const question = (q: Partial<QuestionLue> = {}): QuestionLue => ({
  id: ID,
  kind: "score",
  label: null,
  locks_at: null,
  status: "ouverte",
  position: 1,
  points: 3,
  revealed_at: null,
  match: match(),
  about: null,
  choix: [],
  ...q,
});

const prono = (p: Partial<PronoLu> = {}): PronoLu => ({
  question_id: ID,
  home_score: null,
  away_score: null,
  choice_id: null,
  number_value: null,
  bool_value: null,
  points: null,
  is_default: false,
  ...p,
});

test("saisie : ouverte avant le coup d'envoi d'un match prévu, avec l'affiche", () => {
  assert.deepEqual(etatSaisie(question(), MAINTENANT), { ouverte: true, verrouillage: APRES });
});

test("saisie close : coup d'envoi passé, révélée, résolue, match commencé ; reporté ; annulée ; affiche inconnue", () => {
  assert.equal(etatSaisie(question({ match: match({ kickoff_at: AVANT }) }), MAINTENANT).ouverte, false);
  assert.equal(etatSaisie(question({ revealed_at: AVANT }), MAINTENANT).ouverte, false, "révélée même si le match est déplacé");
  assert.equal(etatSaisie(question({ status: "resolue" }), MAINTENANT).ouverte, false);
  assert.equal(etatSaisie(question({ match: match({ status: "en_cours" }) }), MAINTENANT).ouverte, false);
  assert.deepEqual(etatSaisie(question({ match: match({ status: "reporte" }) }), MAINTENANT), { ouverte: false, raison: "reportee" });
  assert.deepEqual(etatSaisie(question({ status: "annulee" }), MAINTENANT), { ouverte: false, raison: "annulee" });
  assert.deepEqual(etatSaisie(question({ match: match({ home: null, home_label: "Vainqueur A" }) }), MAINTENANT), { ouverte: false, raison: "affiche" });
});

test("question libre : locks_at ; « Qui se qualifie ? » close si son match n'est plus prévu", () => {
  const libre = question({ kind: "oui_non", match: null, label: "Pluie ?", locks_at: APRES });
  assert.equal(etatSaisie(libre, MAINTENANT).ouverte, true);
  assert.equal(etatSaisie({ ...libre, locks_at: AVANT }, MAINTENANT).ouverte, false);
  const qualif = { ...libre, kind: "choix" as const, about: { kickoff_at: APRES, status: "reporte" as const } };
  assert.deepEqual(etatSaisie(qualif, MAINTENANT), { ouverte: false, raison: "reportee" });
});

test("intitulé, drapeau, résumé", () => {
  assert.equal(intitule(question()), "France – Espagne");
  assert.equal(intitule(question({ match: match({ home: null, home_label: "Vainqueur A" }) })), "Vainqueur A – Espagne");
  assert.equal(drapeau("fr"), "🇫🇷");
  assert.equal(drapeau("gb-eng"), "", "pas d'émoji pour une sous-division");
  assert.equal(drapeau(null), "");
  const q = question({ kind: "choix", match: null, label: "Qui ?", choix: [{ id: ID2, label: "France", position: 1 }] });
  assert.equal(resumeProno(question(), prono({ home_score: 2, away_score: 1 })), "2 – 1");
  assert.equal(resumeProno(q, prono({ choice_id: ID2 })), "France");
  assert.equal(resumeProno(q, prono({ bool_value: false })), "Non");
});

test("à faire : saisie ouverte et pas encore de prono ; tri par clôture", () => {
  const q1 = question();
  const q2 = question({ id: ID2, match: match({ kickoff_at: "2027-06-10T18:00:00Z" }) });
  assert.deepEqual(aFaire([q1, q2], [prono()], MAINTENANT).map((q) => q.id), [ID2]);
  assert.deepEqual(trierQuestions([q1, q2]).map((q) => q.id), [ID2, ID]);
});

test("paramètres de save_prediction : une seule valeur, du bon type, bornée", () => {
  assert.deepEqual(parametresSaisie({ questionId: ID, type: "score", domicile: 2, exterieur: 1 }), {
    ok: true,
    params: { p_question_id: ID, p_home: 2, p_away: 1, p_choice_id: null, p_number: null, p_bool: null, p_accept_rules_version: null },
  });
  const r = parametresSaisie({ questionId: ID, type: "oui_non", valeur: true, reglement: 2 });
  assert.equal(r.ok && r.params.p_accept_rules_version, 2);
  const refus = { ok: false, erreur: "Réponse invalide." };
  assert.deepEqual(parametresSaisie({ questionId: "x", type: "score", domicile: 1, exterieur: 1 }), refus, "identifiant invalide");
  assert.deepEqual(parametresSaisie({ questionId: ID, type: "score", domicile: 100, exterieur: 1 }), refus, "score hors 0–99");
  assert.deepEqual(parametresSaisie({ questionId: ID, type: "score", domicile: 1.5, exterieur: 1 }), refus, "score non entier");
  assert.deepEqual(parametresSaisie({ questionId: ID, type: "nombre", valeur: Number.NaN }), refus, "NaN");
  assert.deepEqual(parametresSaisie({ questionId: ID, type: "nombre", valeur: Infinity }), refus, "infini");
  assert.deepEqual(parametresSaisie({ questionId: ID, type: "choix", choix: "pas-un-uuid" }), refus);
  assert.deepEqual(parametresSaisie({ questionId: ID, type: "oui_non", valeur: true, reglement: 0 }), refus, "version invalide");
});

// -----------------------------------------------------------------------------
// P4b
// -----------------------------------------------------------------------------
test("révélation : comme question_revealed (coup d'envoi passé d'un match commencé, clôture passée, résolue, figée)", () => {
  assert.equal(revelee(question(), MAINTENANT), false, "match à venir");
  assert.equal(revelee(question({ match: match({ kickoff_at: AVANT }) }), MAINTENANT), false, "coup d'envoi passé mais match encore « prevu »");
  assert.equal(revelee(question({ match: match({ kickoff_at: AVANT, status: "en_cours" }) }), MAINTENANT), true);
  assert.equal(revelee(question({ match: match({ kickoff_at: AVANT, status: "termine" }) }), MAINTENANT), true);
  assert.equal(revelee(question({ match: match({ kickoff_at: APRES, status: "en_cours" }) }), MAINTENANT), false, "statut avancé avant l'heure");
  assert.equal(revelee(question({ match: match({ kickoff_at: AVANT, status: "reporte" }) }), MAINTENANT), false, "reporté : jamais");
  assert.equal(revelee(question({ match: match({ status: "reporte" }), revealed_at: AVANT }), MAINTENANT), true, "révélation figée");
  assert.equal(revelee(question({ status: "resolue" }), MAINTENANT), true, "résolue");
  const libre = (locks_at: string) => question({ kind: "oui_non", match: null, label: "Prolongation ?", locks_at });
  assert.equal(revelee(libre(AVANT), MAINTENANT), true, "question libre : clôture passée");
  assert.equal(revelee(libre(APRES), MAINTENANT), false, "question libre : avant la clôture");
});

test("répartition : la réponse la plus fréquente d'abord, puis l'ordre alphabétique", () => {
  const q = question();
  const r = repartition(q, [
    prono({ home_score: 1, away_score: 0 }),
    prono({ home_score: 2, away_score: 1 }),
    prono({ home_score: 2, away_score: 1 }),
    prono({ home_score: 0, away_score: 0 }),
  ]);
  assert.deepEqual(r, [
    { reponse: "2 – 1", nombre: 2 },
    { reponse: "0 – 0", nombre: 1 },
    { reponse: "1 – 0", nombre: 1 },
  ]);
  assert.deepEqual(repartition(q, []), []);
});

test("historique : questions révélées seulement, dans l'ordre des coups d'envoi, total cumulé", () => {
  const Q1 = "33333333-3333-4333-8333-333333333333";
  const Q3 = "44444444-4444-4444-8444-444444444444";
  const tot = question({ id: Q1, match: match({ kickoff_at: "2027-06-01T19:00:00Z", status: "termine" }) });
  const tard = question({ id: ID2, match: match({ kickoff_at: "2027-06-05T19:00:00Z", status: "termine" }) });
  const avenir = question({ id: ID, match: match() });
  const annulee = question({ id: Q3, status: "annulee", match: match({ kickoff_at: AVANT, status: "termine" }) });
  const h = historique(
    [avenir, tard, annulee, tot],
    [
      prono({ question_id: ID2, home_score: 1, away_score: 1, points: 3 }),
      prono({ question_id: Q1, home_score: 2, away_score: 0, points: 1 }),
      prono({ question_id: ID, home_score: 0, away_score: 0 }),
      prono({ question_id: Q3, home_score: 0, away_score: 0, points: 0 }),
    ],
    MAINTENANT,
  );
  assert.deepEqual(h.map((l) => [l.question.id, l.cumul]), [[Q1, 1], [ID2, 4]], "à venir et annulée exclues");
  const enAttente = historique([tot], [prono({ question_id: Q1, home_score: 2, away_score: 0 })], MAINTENANT);
  assert.equal(enAttente[0].cumul, 0, "pas encore compté : n'ajoute rien");
});

test("bonne réponse : seulement une fois la question résolue", () => {
  assert.equal(bonneReponse(question({ answer_home: 2, answer_away: 1 })), null, "pas résolue");
  assert.equal(bonneReponse(question({ status: "resolue", answer_home: 2, answer_away: 1 })), "2 – 1");
  assert.equal(bonneReponse(question({ status: "resolue", kind: "oui_non", match: null, answer_bool: false })), "Non");
  assert.equal(bonneReponse(question({ status: "resolue" })), null, "aucune réponse posée");
});

test("noms et rangs", () => {
  const noms = new Map([[ID, "Camille"]]);
  assert.equal(nomParticipant(noms, ID), "Camille");
  assert.equal(nomParticipant(noms, ID2), "Participant", "nom introuvable : repli neutre");
  assert.equal(nomParticipant(noms, null), "Participant");
  assert.equal(rangCourt(1), "1er");
  assert.equal(rangCourt(2), "2e");
  assert.equal(rangCourt(11), "11e");
});
