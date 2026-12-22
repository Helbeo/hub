// PRONOS (P5a, P5b) : règles des écrans admin du concours (heures de Paris, création,
// réglages et barème figé hors brouillon, règlement). La base revérifie tout (P3).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  actionsQuestion,
  isoVersParis,
  modeleReglement,
  parametresCreation,
  parametresModifQuestion,
  parametresQualif,
  parametresQuestion,
  parametresReglages,
  parametresReponse,
  parisVersIso,
  reponsesProposees,
  texteReglement,
} from "../../src/lib/pronos-admin-regles.ts";

const ID = "11111111-1111-4111-8111-111111111111";

test("heure de Paris ↔ instant : hiver (UTC+1), été (UTC+2), aller-retour, refus", () => {
  assert.equal(parisVersIso("2027-01-15T21:00"), "2027-01-15T20:00:00.000Z");
  assert.equal(parisVersIso("2027-06-11T21:00"), "2027-06-11T19:00:00.000Z");
  assert.equal(isoVersParis("2027-06-11T19:00:00Z"), "2027-06-11T21:00");
  assert.equal(isoVersParis("2027-01-15T20:00:00Z"), "2027-01-15T21:00");
  for (const local of ["2027-03-28T03:30", "2027-10-31T01:30", "2027-07-01T00:00"]) {
    assert.equal(isoVersParis(parisVersIso(local)!), local, local);
  }
  assert.equal(parisVersIso("2027-02-30T10:00"), null, "jour inexistant");
  assert.equal(parisVersIso("2027-06-11 21:00"), null, "format");
  assert.equal(parisVersIso(""), null);
});

test("création : type, titre, compétition requise sur un événement, clôture requise pour un quotidien", () => {
  assert.deepEqual(parametresCreation({ genre: "evenement", titre: "  Coupe  ", competition: ID, cloture: "" }), {
    ok: true,
    valeur: { p_kind: "evenement", p_title: "Coupe", p_competition_id: ID, p_closes_at: null, p_resolves_at: null },
  });
  assert.deepEqual(parametresCreation({ genre: "quotidien", titre: "Défi", competition: ID, cloture: "2027-06-11T21:00" }), {
    ok: true,
    valeur: { p_kind: "quotidien", p_title: "Défi", p_competition_id: null, p_closes_at: "2027-06-11T19:00:00.000Z", p_resolves_at: null },
  });
  assert.equal(parametresCreation({ genre: "x", titre: "a", competition: ID, cloture: "" }).ok, false);
  assert.equal(parametresCreation({ genre: "evenement", titre: " ", competition: ID, cloture: "" }).ok, false, "titre vide");
  assert.equal(parametresCreation({ genre: "evenement", titre: "a".repeat(121), competition: ID, cloture: "" }).ok, false);
  assert.equal(parametresCreation({ genre: "evenement", titre: "a", competition: "x", cloture: "" }).ok, false, "compétition");
  assert.equal(parametresCreation({ genre: "quotidien", titre: "a", competition: "", cloture: "" }).ok, false, "clôture requise");
});

const formulaire = (v: Record<string, string>) => (nom: string) => v[nom] ?? null;
const reglages = {
  titre: "Coupe",
  cloture: "2027-07-19T21:00",
  resolution: "2027-07-20T21:00",
  points_exact: "3",
  points_outcome: "1",
  points_goal_diff: "0",
  coef_groupes: "1",
  coef_finale: "3",
  defaut_1_1: "on",
};

test("réglages : en brouillon, barème complet ; coefficient 1 non envoyé", () => {
  const r = parametresReglages(ID, true, ["groupes", "finale"], formulaire(reglages));
  assert.ok(r.ok);
  assert.deepEqual(r.valeur, {
    p_contest: ID,
    p_title: "Coupe",
    p_closes_at: "2027-07-19T19:00:00.000Z",
    p_resolves_at: "2027-07-20T19:00:00.000Z",
    p_points_exact: 3,
    p_points_outcome: 1,
    p_points_goal_diff: 0,
    p_stage_multipliers: { finale: 3 },
    p_default_score_enabled: true,
  });
});

test("réglages : concours ouvert → barème jamais envoyé (figé), même si le formulaire en contient", () => {
  const r = parametresReglages(ID, false, ["groupes", "finale"], formulaire({ ...reglages, points_exact: "50" }));
  assert.ok(r.ok);
  assert.equal(r.valeur.p_points_exact, null);
  assert.equal(r.valeur.p_stage_multipliers, null);
  assert.equal(r.valeur.p_default_score_enabled, null);
});

test("réglages : refus (points hors bornes ou décimaux, coefficient 0 ou 11, résultats avant clôture, identifiant)", () => {
  const essai = (v: Record<string, string>) => parametresReglages(ID, true, ["groupes", "finale"], formulaire({ ...reglages, ...v })).ok;
  assert.equal(essai({ points_exact: "101" }), false);
  assert.equal(essai({ points_outcome: "1.5" }), false);
  assert.equal(essai({ points_goal_diff: "" }), false);
  assert.equal(essai({ coef_finale: "0" }), false);
  assert.equal(essai({ coef_finale: "11" }), false);
  assert.equal(essai({ resolution: "2027-07-18T21:00" }), false);
  assert.equal(essai({ titre: "" }), false);
  assert.equal(parametresReglages("x", true, [], formulaire(reglages)).ok, false);
});

test("règlement : texte requis, 50 000 caractères au plus ; modèle sans vocabulaire de pari", () => {
  assert.deepEqual(texteReglement("  Texte  "), { ok: true, valeur: "Texte" });
  assert.equal(texteReglement("   ").ok, false);
  assert.equal(texteReglement("a".repeat(50_001)).ok, false);
  const modele = modeleReglement("Coupe", "CSE Démo");
  assert.match(modele, /gratuite, libre et facultative, sans mise ni contrepartie financière/);
  assert.match(modele, /« Coupe » organisé par CSE Démo/);
  assert.doesNotMatch(modele, /\b(pari|cote|parier|gain)/i);
  const interne = modeleReglement("Quiz de Noël", "CSE Démo", "quotidien");
  assert.doesNotMatch(interne, /résultat officiel|coup d'envoi du match/, "concours interne : ni résultat officiel ni coup d'envoi en premier");
  assert.match(interne, /clôture de la question/);
  assert.doesNotMatch(interne, /\b(pari|cote|parier|gain)/i);
});

// -----------------------------------------------------------------------------
// P5b
// -----------------------------------------------------------------------------
const Q = "22222222-2222-4222-8222-222222222222";
const f2 = (v: Record<string, string>) => (nom: string) => v[nom] ?? null;

test("question libre : type, libellé, clôture facultative, points, réponses d'une question à choix", () => {
  assert.deepEqual(parametresQuestion(ID, f2({ genre: "oui_non", libelle: " Prolongation ? ", cloture: "", points: "3" })), {
    ok: true,
    valeur: { p_contest: ID, p_kind: "oui_non", p_label: "Prolongation ?", p_locks_at: null, p_points: 3, p_choices: null },
  });
  const choix = parametresQuestion(ID, f2({ genre: "choix", libelle: "Meilleur buteur ?", cloture: "2027-06-11T21:00", points: "5", reponses: "Alice\n\n Bob \r\nChloé" }));
  assert.ok(choix.ok);
  assert.deepEqual(choix.valeur.p_choices, ["Alice", "Bob", "Chloé"]);
  assert.equal(choix.valeur.p_locks_at, "2027-06-11T19:00:00.000Z");
  assert.equal(parametresQuestion(ID, f2({ genre: "x", libelle: "a", points: "3" })).ok, false);
  assert.equal(parametresQuestion(ID, f2({ genre: "nombre", libelle: "", points: "3" })).ok, false);
  assert.equal(parametresQuestion(ID, f2({ genre: "nombre", libelle: "a", points: "101" })).ok, false);
  assert.equal(parametresQuestion(ID, f2({ genre: "choix", libelle: "a", points: "3", reponses: "Seule" })).ok, false);
});

test("réponses proposées : distinctes (sans tenir compte de la casse), 2 à 50, 120 caractères", () => {
  assert.equal(reponsesProposees("Oui\noui").ok, false);
  assert.equal(reponsesProposees(Array.from({ length: 51 }, (_, i) => `R${i}`).join("\n")).ok, false);
  assert.equal(reponsesProposees(`a\n${"b".repeat(121)}`).ok, false);
  assert.equal(reponsesProposees("a\nb").ok, true);
});

test("modification : clôture envoyée seulement si elle est modifiable", () => {
  const r = parametresModifQuestion(Q, false, f2({ libelle: "Nouveau", cloture: "2027-06-11T21:00", points: "4" }));
  assert.deepEqual(r, { ok: true, valeur: { p_question: Q, p_label: "Nouveau", p_locks_at: null, p_points: 4 } });
  const r2 = parametresModifQuestion(Q, true, f2({ libelle: "Nouveau", cloture: "2027-06-11T21:00", points: "4" }));
  assert.ok(r2.ok);
  assert.equal(r2.valeur.p_locks_at, "2027-06-11T19:00:00.000Z");
  assert.equal(parametresModifQuestion(Q, true, f2({ libelle: "Nouveau", cloture: "", points: "4" })).ok, false);
});

test("bonne réponse : une seule valeur, selon le type", () => {
  const base = { p_question: Q, p_home: null, p_away: null, p_choice_id: null, p_number: null, p_bool: null };
  assert.deepEqual(parametresReponse(Q, "score", f2({ domicile: "2", exterieur: "0" })), { ok: true, valeur: { ...base, p_home: 2, p_away: 0 } });
  assert.deepEqual(parametresReponse(Q, "oui_non", f2({ valeur: "non" })), { ok: true, valeur: { ...base, p_bool: false } });
  assert.deepEqual(parametresReponse(Q, "choix", f2({ choix: ID })), { ok: true, valeur: { ...base, p_choice_id: ID } });
  assert.deepEqual(parametresReponse(Q, "nombre", f2({ nombre: "12,5" })), { ok: true, valeur: { ...base, p_number: 12.5 } });
  assert.equal(parametresReponse(Q, "score", f2({ domicile: "201", exterieur: "0" })).ok, false);
  assert.equal(parametresReponse(Q, "oui_non", f2({})).ok, false);
  assert.equal(parametresReponse(Q, "choix", f2({ choix: "x" })).ok, false);
  assert.equal(parametresReponse(Q, "nombre", f2({ nombre: "abc" })).ok, false);
});

test("« Qui se qualifie ? » : match et points", () => {
  assert.deepEqual(parametresQualif(ID, f2({ match: Q, points: "3" })), { ok: true, valeur: { p_contest: ID, p_match_id: Q, p_points: 3 } });
  assert.equal(parametresQualif(ID, f2({ match: "", points: "3" })).ok, false);
});

test("actions possibles sur une question (mêmes règles que P3)", () => {
  const maintenant = new Date("2027-06-10T12:00:00Z");
  const libre = { match_id: null, about_match_id: null, status: "ouverte" as const, locks_at: "2027-06-11T19:00:00Z" };
  const o = { revelee: false, pronos: 0, statutConcours: "ouvert" as const, maintenant };
  assert.deepEqual(actionsQuestion(libre, o), { modifier: true, resoudre: false, annuler: true, retablir: false, supprimer: true });
  assert.equal(actionsQuestion(libre, { ...o, pronos: 2 }).supprimer, false, "des pronos : annuler plutôt");
  const verrouillee = { ...libre, locks_at: "2027-06-09T19:00:00Z" };
  assert.deepEqual(actionsQuestion(verrouillee, { ...o, revelee: true, pronos: 2 }), { modifier: false, resoudre: true, annuler: true, retablir: false, supprimer: false });
  const match = { ...libre, match_id: Q };
  assert.deepEqual(actionsQuestion(match, o), { modifier: false, resoudre: false, annuler: true, retablir: false, supprimer: false });
  assert.deepEqual(actionsQuestion({ ...match, status: "annulee" }, { ...o, statutConcours: "brouillon" }).retablir, true);
  assert.deepEqual(actionsQuestion({ ...match, status: "annulee" }, o).retablir, false, "rétablir : brouillon seulement");
  assert.deepEqual(actionsQuestion(libre, { ...o, statutConcours: "termine" }), { modifier: false, resoudre: false, annuler: false, retablir: false, supprimer: false });
});

test("P7 : match du CSE → question de score « Équipe A – Équipe B », clôture au coup d'envoi", async () => {
  const { parametresMatchPerso } = await import("../../src/lib/pronos-admin-regles.ts");
  const { equipesMatchPerso } = await import("../../src/lib/pronos-regles.ts");
  const C = "11111111-1111-4111-8111-111111111111";
  const f = (o: Record<string, string>) => (n: string) => o[n] ?? null;
  const r = parametresMatchPerso(C, f({ domicile: " Compta  ", exterieur: "Informatique", coup_envoi: "2027-06-15T18:30" }));
  assert.deepEqual(r, {
    ok: true,
    valeur: { p_contest: C, p_kind: "score", p_label: "Compta – Informatique", p_locks_at: "2027-06-15T16:30:00.000Z", p_points: 3, p_choices: null },
  }, "été : Paris = UTC+2");
  const erreur = (o: Record<string, string>) => {
    const x = parametresMatchPerso(C, f(o));
    return x.ok ? null : x.erreur;
  };
  assert.equal(erreur({ domicile: "", exterieur: "B", coup_envoi: "2027-06-15T18:30" }), "Équipe à domicile : 1 à 60 caractères.");
  assert.equal(erreur({ domicile: "A", exterieur: "x".repeat(61), coup_envoi: "2027-06-15T18:30" }), "Équipe à l'extérieur : 1 à 60 caractères.");
  assert.equal(erreur({ domicile: "A – B", exterieur: "C", coup_envoi: "2027-06-15T18:30" }), "Équipe à domicile : sans tiret long (–).");
  assert.equal(erreur({ domicile: "Compta", exterieur: "compta", coup_envoi: "2027-06-15T18:30" }), "Choisissez deux équipes différentes.");
  assert.equal(erreur({ domicile: "A", exterieur: "B", coup_envoi: "" }), "Coup d'envoi : date requise.");
  assert.equal(parametresMatchPerso("x", f({})).ok, false);

  assert.deepEqual(equipesMatchPerso({ kind: "score", label: "Compta – Informatique" }), ["Compta", "Informatique"]);
  assert.equal(equipesMatchPerso({ kind: "score", label: "Score de la finale ?" }), null, "question de score ordinaire");
  assert.equal(equipesMatchPerso({ kind: "oui_non", label: "A – B" }), null, "pas une question de score");
  assert.equal(equipesMatchPerso({ kind: "score", match: {}, label: null }), null, "match du catalogue");
});

test("P7 : score d'un match du catalogue saisi par le CSE (après le coup d'envoi, prioritaire sur le catalogue)", async () => {
  const { parametresScoreMatch, scoreMatchModifiable } = await import("../../src/lib/pronos-admin-regles.ts");
  const { scoreOfficiel } = await import("../../src/lib/pronos-regles.ts");
  const Q = "11111111-1111-4111-8111-111111111111";
  const maintenant = new Date("2027-06-10T12:00:00Z");
  const q = { match_id: Q, status: "ouverte" as const, coup_envoi: "2027-06-10T11:00:00Z" };
  assert.equal(scoreMatchModifiable(q, "ouvert", maintenant), true);
  assert.equal(scoreMatchModifiable({ ...q, coup_envoi: "2027-06-10T13:00:00Z" }, "ouvert", maintenant), false, "avant le coup d'envoi");
  assert.equal(scoreMatchModifiable({ ...q, status: "annulee" }, "ouvert", maintenant), false, "question annulée");
  assert.equal(scoreMatchModifiable(q, "termine", maintenant), false, "concours terminé");
  assert.equal(scoreMatchModifiable({ ...q, match_id: null }, "ouvert", maintenant), false, "question libre");

  const f = (o: Record<string, string>) => (n: string) => o[n] ?? null;
  assert.deepEqual(parametresScoreMatch(Q, f({ domicile: "2", exterieur: "0" })), { ok: true, valeur: { p_question: Q, p_home: 2, p_away: 0 } });
  assert.equal(parametresScoreMatch(Q, f({ domicile: "2" })).ok, false, "les deux scores");
  assert.equal(parametresScoreMatch("x", f({ domicile: "2", exterieur: "0" })).ok, false);

  const base = {
    id: Q, kind: "score" as const, label: null, locks_at: null, status: "ouverte" as const, position: 1, points: 3, revealed_at: null,
    about: null, choix: [],
    match: { kickoff_at: "2027-06-10T11:00:00Z", status: "termine" as const, home_score: 2, away_score: 1, home_label: null, away_label: null, stage: null, home: null, away: null },
  };
  assert.deepEqual(scoreOfficiel(base), { domicile: 2, exterieur: 1, source: "catalogue" });
  assert.deepEqual(scoreOfficiel({ ...base, status: "resolue", answer_home: 0, answer_away: 0 }), { domicile: 0, exterieur: 0, source: "cse" }, "le CSE prime");
  assert.equal(scoreOfficiel({ ...base, match: { ...base.match, status: "en_cours" as const } }), null, "pas encore terminé, rien saisi");
  assert.equal(scoreOfficiel({ ...base, match: null }), null, "question libre");
});

test("page Scores : matchs commencés des concours ouverts, du catalogue ou ajoutés par le CSE", async () => {
  const { scoreAGerer } = await import("../../src/lib/pronos-admin-regles.ts");
  const maintenant = new Date("2027-06-10T12:00:00Z");
  const passe = "2027-06-10T11:00:00Z";
  const futur = "2027-06-10T13:00:00Z";
  const match = (kickoff_at: string, status = "prevu") => ({
    match_id: "m", about_match_id: null, kind: "score", label: null, status: "ouverte" as const, locks_at: null, match: { kickoff_at, status },
  });
  const perso = (locks_at: string) => ({
    match_id: null, about_match_id: null, kind: "score", label: "Compta – Informatique", status: "ouverte" as const, locks_at, match: null,
  });
  assert.equal(scoreAGerer(match(passe), "ouvert", maintenant), "catalogue");
  assert.equal(scoreAGerer(match(futur), "ouvert", maintenant), null, "pas commencé");
  assert.equal(scoreAGerer(match(passe), "brouillon", maintenant), null, "concours pas publié");
  assert.equal(scoreAGerer(match(passe), "termine", maintenant), null, "concours terminé");
  assert.equal(scoreAGerer({ ...match(passe), status: "annulee" }, "ouvert", maintenant), null, "retiré du concours");
  assert.equal(scoreAGerer(match(passe, "annule"), "ouvert", maintenant), null, "annulé au catalogue");
  assert.equal(scoreAGerer({ ...match(passe, "annule"), status: "resolue" }, "ouvert", maintenant), "catalogue", "score déjà saisi : reste corrigeable");
  assert.equal(scoreAGerer(perso(passe), "ouvert", maintenant), "perso");
  assert.equal(scoreAGerer(perso(futur), "ouvert", maintenant), null);
  assert.equal(scoreAGerer({ ...perso(passe), kind: "oui_non", label: "Un penalty ?" }, "ouvert", maintenant), null, "question libre : page Questions");
});
