// Calendrier commun des matchs (P6) : formulaires (statut, coup d'envoi, affiche) et actions
// proposées selon l'état du match. La base revérifie tout (63_pronos_editeur.test.sql).
import { test } from "node:test";
import assert from "node:assert/strict";
import { etatMatchEditeur, parametresAffiche, parametresCoupEnvoi, parametresStatut } from "../../src/lib/pronos-editeur-regles.ts";

const M = "11111111-1111-4111-8111-111111111111";
const T1 = "22222222-2222-4222-8222-222222222222";
const T2 = "33333333-3333-4333-8333-333333333333";
const champs = (o: Record<string, string>) => (n: string) => o[n] ?? null;

test("statut : prévu, reporté ou annulé, jamais de score ni de fin de match depuis la console", () => {
  for (const statut of ["prevu", "reporte", "annule"] as const) {
    assert.deepEqual(parametresStatut(M, champs({ statut })), { ok: true, valeur: { p_match: M, p_status: statut, p_home: null, p_away: null } });
  }
  for (const statut of ["en_cours", "termine", "fini", ""]) {
    assert.deepEqual(parametresStatut(M, champs({ statut, domicile: "2", exterieur: "1" })), { ok: false, erreur: "Choisissez un statut." }, statut);
  }
  assert.deepEqual(parametresStatut("pas-un-id", champs({ statut: "prevu" })), { ok: false, erreur: "Match introuvable." });
});

test("coup d'envoi : heure de Paris, dans le futur", () => {
  const maintenant = new Date("2027-01-10T12:00:00Z");
  assert.deepEqual(parametresCoupEnvoi(M, champs({ coup_envoi: "2027-01-15T21:00" }), maintenant), {
    ok: true,
    valeur: { p_match: M, p_kickoff: "2027-01-15T20:00:00.000Z" },
  }, "hiver : Paris = UTC+1");
  const r = parametresCoupEnvoi(M, champs({ coup_envoi: "2027-01-10T12:30" }), maintenant);
  assert.deepEqual(r, { ok: false, erreur: "Le nouveau coup d'envoi doit être dans le futur." }, "12 h 30 à Paris = 11 h 30 UTC, passé");
  assert.deepEqual(parametresCoupEnvoi(M, champs({ coup_envoi: "" }), maintenant), { ok: false, erreur: "Coup d'envoi : date invalide." });
});

test("affiche : une équipe ou « à déterminer » de chaque côté, jamais deux fois la même", () => {
  assert.deepEqual(parametresAffiche(M, champs({ domicile: T1, exterieur: T2 })), { ok: true, valeur: { p_match: M, p_home: T1, p_away: T2 } });
  assert.deepEqual(parametresAffiche(M, champs({ domicile: T1, exterieur: "" })), { ok: true, valeur: { p_match: M, p_home: T1, p_away: null } });
  assert.deepEqual(parametresAffiche(M, champs({ domicile: "", exterieur: "" })), { ok: true, valeur: { p_match: M, p_home: null, p_away: null } });
  assert.deepEqual(parametresAffiche(M, champs({ domicile: T1, exterieur: T1 })), { ok: false, erreur: "Choisissez deux équipes différentes." });
  assert.deepEqual(parametresAffiche(M, champs({ domicile: "France", exterieur: T1 })), { ok: false, erreur: "Équipe introuvable." });
});

test("actions proposées selon le coup d'envoi et le statut", () => {
  const maintenant = new Date("2027-01-10T12:00:00Z");
  const m = (kickoff_at: string, status: "prevu" | "en_cours" | "termine" | "reporte" | "annule", equipes = true) => ({
    kickoff_at,
    status,
    home_team_id: equipes ? T1 : null,
    away_team_id: equipes ? T2 : null,
  });
  const passe = "2027-01-10T11:00:00Z";
  const futur = "2027-01-12T20:00:00Z";
  assert.deepEqual(etatMatchEditeur(m(passe, "prevu"), maintenant), { statutModifiable: true, dateModifiable: false, afficheModifiable: false, afficheComplete: true });
  for (const s of ["en_cours", "termine"] as const) {
    assert.equal(etatMatchEditeur(m(passe, s), maintenant).statutModifiable, false, `${s} : le résultat du catalogue est gardé`);
  }
  assert.deepEqual(etatMatchEditeur(m(futur, "prevu", false), maintenant), { statutModifiable: true, dateModifiable: true, afficheModifiable: true, afficheComplete: false });
  assert.equal(etatMatchEditeur(m(futur, "reporte"), maintenant).dateModifiable, true, "reporté à venir : nouvelle date possible");
  assert.equal(etatMatchEditeur(m(futur, "annule"), maintenant).dateModifiable, false, "annulé : rétablir d'abord");
  assert.equal(etatMatchEditeur(m(passe, "reporte"), maintenant).dateModifiable, false, "coup d'envoi passé : date figée");
});
