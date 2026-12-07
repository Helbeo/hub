// Éditeur des scores (P6) : formulaires (résultat, coup d'envoi, affiche) et actions
// proposées selon l'état du match. La base revérifie tout (63_pronos_editeur.test.sql).
import { test } from "node:test";
import assert from "node:assert/strict";
import { etatMatchEditeur, parametresAffiche, parametresCoupEnvoi, parametresResultat } from "../../src/lib/pronos-editeur-regles.ts";

const M = "11111111-1111-4111-8111-111111111111";
const T1 = "22222222-2222-4222-8222-222222222222";
const T2 = "33333333-3333-4333-8333-333333333333";
const champs = (o: Record<string, string>) => (n: string) => o[n] ?? null;

test("résultat : statut et score du temps réglementaire", () => {
  assert.deepEqual(parametresResultat(M, champs({ statut: "termine", domicile: "2", exterieur: "1" })), {
    ok: true,
    valeur: { p_match: M, p_status: "termine", p_home: 2, p_away: 1 },
  });
  assert.deepEqual(parametresResultat(M, champs({ statut: "en_cours", domicile: "", exterieur: "" })), {
    ok: true,
    valeur: { p_match: M, p_status: "en_cours", p_home: null, p_away: null },
  }, "en cours sans score");
  assert.deepEqual(parametresResultat(M, champs({ statut: "reporte" })), {
    ok: true,
    valeur: { p_match: M, p_status: "reporte", p_home: null, p_away: null },
  });
  const erreur = (o: Record<string, string>, id = M) => {
    const r = parametresResultat(id, champs(o));
    return r.ok ? null : r.erreur;
  };
  assert.equal(erreur({ statut: "termine" }), "Un match terminé a besoin de son score.");
  assert.equal(erreur({ statut: "termine", domicile: "1" }), "Score : renseignez les deux équipes.");
  assert.equal(erreur({ statut: "annule", domicile: "0", exterieur: "0" }), "Pas de score pour un match prévu, reporté ou annulé : videz les cases.");
  assert.equal(erreur({ statut: "fini", domicile: "1", exterieur: "0" }), "Choisissez un statut.");
  for (const mauvais of ["-1", "201", "1.5", "deux"]) {
    assert.equal(erreur({ statut: "termine", domicile: mauvais, exterieur: "0" }), "Score : nombre entier de 0 à 200.", mauvais);
  }
  assert.equal(erreur({ statut: "termine", domicile: "1", exterieur: "0" }, "pas-un-id"), "Match introuvable.");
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
  assert.deepEqual(etatMatchEditeur(m(passe, "prevu"), maintenant), { aSaisir: true, dateModifiable: false, afficheModifiable: false, afficheComplete: true });
  assert.equal(etatMatchEditeur(m(passe, "en_cours"), maintenant).aSaisir, true, "en cours : résultat attendu");
  for (const s of ["termine", "reporte", "annule"] as const) {
    assert.equal(etatMatchEditeur(m(passe, s), maintenant).aSaisir, false, s);
  }
  assert.deepEqual(etatMatchEditeur(m(futur, "prevu", false), maintenant), { aSaisir: false, dateModifiable: true, afficheModifiable: true, afficheComplete: false });
  assert.equal(etatMatchEditeur(m(futur, "reporte"), maintenant).dateModifiable, true, "reporté à venir : nouvelle date possible");
  assert.equal(etatMatchEditeur(m(futur, "annule"), maintenant).dateModifiable, false, "annulé : rétablir d'abord");
  assert.equal(etatMatchEditeur(m(passe, "reporte"), maintenant).dateModifiable, false, "coup d'envoi passé : date figée");
});
