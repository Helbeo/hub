// PRONOS (P5a) : règles des écrans admin du concours (heures de Paris, création,
// réglages et barème figé hors brouillon, règlement). La base revérifie tout (P3).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isoVersParis,
  modeleReglement,
  parametresCreation,
  parametresReglages,
  parisVersIso,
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
  assert.match(modele, /gratuite, sans mise ni contrepartie financière/);
  assert.match(modele, /« Coupe » organisé par CSE Démo/);
  assert.doesNotMatch(modele, /\b(pari|cote|parier|gain)/i);
});
