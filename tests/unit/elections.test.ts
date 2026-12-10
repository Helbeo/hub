// Élections et candidats (migration 32) : règles du formulaire (mêmes que la base), saisie
// des candidats (un par ligne), affichage dans le temps, contrôle des PDF.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  documentDuCse,
  ecrireCandidats,
  electionsAffichees,
  estPdf,
  etatElection,
  lireCandidats,
  prochaineElection,
  validerElection,
  validerListe,
} from "../../src/lib/elections-regles.ts";

const E = { titre: "Élections 2027", premierTour: "2027-03-10", secondTour: "", modalites: "", lien: "" };

test("élection : valeurs nettoyées, vides → null", () => {
  assert.deepEqual(validerElection({ ...E, titre: "  Élections 2027 ", secondTour: "2027-03-24", modalites: " Vote en ligne.\r\n", lien: " https://vote.example.fr " }), {
    ok: true,
    valeur: { titre: "Élections 2027", premierTour: "2027-03-10", secondTour: "2027-03-24", modalites: "Vote en ligne.", lien: "https://vote.example.fr" },
  });
});

test("élection : refus (mêmes messages que la base)", () => {
  const erreur = (c: Partial<typeof E>) => {
    const r = validerElection({ ...E, ...c });
    return r.ok ? null : r.erreur;
  };
  assert.equal(erreur({ titre: " " }), "Donnez un titre à l'élection.");
  assert.equal(erreur({ premierTour: "" }), "Indiquez la date du premier tour.");
  assert.equal(erreur({ premierTour: "10/03/2027" }), "Indiquez la date du premier tour.");
  assert.equal(erreur({ secondTour: "2027-03-10" }), "Le second tour doit avoir lieu après le premier.");
  assert.equal(erreur({ lien: "http://vote.fr" }), "Le lien doit être une adresse complète commençant par https://");
  assert.equal(erreur({ lien: "javascript:alert(1)" }), "Le lien doit être une adresse complète commençant par https://");
});

test("candidats : un par ligne, poste après une virgule, lignes vides ignorées, aller-retour", () => {
  const r = lireCandidats(" Chloé Durand , Logistique \r\n\n Marc Petit \n", "titulaire");
  assert.deepEqual(r, {
    ok: true,
    valeur: [
      { full_name: "Chloé Durand", mandate: "titulaire", job_title: "Logistique" },
      { full_name: "Marc Petit", mandate: "titulaire", job_title: null },
    ],
  });
  const lus = [
    { full_name: "Marc Petit", mandate: "titulaire" as const, position: 2, job_title: null },
    { full_name: "Chloé Durand", mandate: "titulaire" as const, position: 1, job_title: "Logistique" },
    { full_name: "Léa Roux", mandate: "suppleant" as const, position: 1, job_title: null },
  ];
  assert.equal(ecrireCandidats(lus, "titulaire"), "Chloé Durand, Logistique\nMarc Petit");
  assert.equal(ecrireCandidats(lus, "suppleant"), "Léa Roux");
  const vide = lireCandidats(", Logistique", "suppleant");
  assert.equal(vide.ok ? null : vide.erreur, "Chaque candidat doit avoir un nom.");
});

test("liste : titulaires puis suppléants, nom obligatoire", () => {
  const r = validerListe({ nom: " Liste unie ", college: " ", titulaires: "A\nB", suppleants: "C" });
  assert.ok(r.ok);
  assert.deepEqual(r.valeur.candidats.map((c) => `${c.mandate}:${c.full_name}`), ["titulaire:A", "titulaire:B", "suppleant:C"]);
  assert.equal(r.valeur.college, null);
  const sansNom = validerListe({ nom: "", college: "", titulaires: "", suppleants: "" });
  assert.equal(sansNom.ok ? null : sansNom.erreur, "Indiquez le nom de la liste.");
});

test("affichage : à venir, en cours, terminée depuis moins de 30 jours ; prochaine élection pour l'accueil", () => {
  const passee = { first_round: "2026-01-10", second_round: null };
  const recente = { first_round: "2026-11-20", second_round: "2026-12-01" };
  const future = { first_round: "2027-03-10", second_round: "2027-03-24" };
  assert.deepEqual(electionsAffichees([future, passee, recente], "2026-12-09"), [recente, future]);
  assert.equal(prochaineElection([future, passee, recente], "2026-12-09"), future);
  assert.equal(prochaineElection([passee], "2026-12-09"), null);
  assert.equal(etatElection(future, "2026-12-09"), "a_venir");
  assert.equal(etatElection(future, "2027-03-15"), "en_cours", "entre les deux tours");
  assert.equal(etatElection(future, "2027-03-24"), "en_cours", "jour du second tour");
  assert.equal(etatElection(recente, "2026-12-09"), "terminee");
});

test("documents : PDF reconnu à son contenu, rangé dans le dossier du CSE", () => {
  assert.equal(estPdf(new TextEncoder().encode("%PDF-1.7\n…")), true);
  assert.equal(estPdf(new TextEncoder().encode("<html>")), false);
  const org = "33333333-3333-4333-8333-333333333333";
  const nom = "11111111-1111-4111-8111-111111111111";
  assert.equal(documentDuCse(`${org}/${nom}.pdf`, org), true);
  assert.equal(documentDuCse(`${org}/${nom}.jpg`, org), false);
  assert.equal(documentDuCse(`${nom}/${nom}.pdf`, org), false);
});
