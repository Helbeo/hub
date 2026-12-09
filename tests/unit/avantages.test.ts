// Brique « Mes avantages » (migration 26) : règles du formulaire (mêmes que save_offer),
// liens sûrs, validité, regroupement par catégorie ; lien d'offre ouvert sans opener.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CATEGORIES,
  estValable,
  libelleCategorie,
  lienSur,
  parCategorie,
  phraseFin,
  siteDuLien,
  validerAvantage,
} from "../../src/lib/avantages-regles.ts";

const champs = (autres: Partial<Record<string, unknown>> = {}) => ({
  titre: "  -20 % au cinéma ",
  categorie: "billetterie",
  description: "  Sur présentation de la carte.\r\nHors week-end.  ",
  code: " CINE20 ",
  lien: " https://www.cinema.example.fr/cse ",
  finLe: "2027-06-30",
  ...autres,
});

test("formulaire : textes nettoyés, champs facultatifs vides → null", () => {
  const r = validerAvantage(champs());
  assert.deepEqual(r, {
    ok: true,
    valeur: {
      titre: "-20 % au cinéma",
      categorie: "billetterie",
      description: "Sur présentation de la carte.\nHors week-end.",
      code: "CINE20",
      lien: "https://www.cinema.example.fr/cse",
      finLe: "2027-06-30",
    },
  });
  const vide = validerAvantage(champs({ description: " ", code: "", lien: null, finLe: "" }));
  assert.ok(vide.ok);
  assert.deepEqual([vide.valeur.description, vide.valeur.code, vide.valeur.lien, vide.valeur.finLe], [null, null, null, null]);
});

test("formulaire : refus avec les messages de la base", () => {
  const erreur = (autres: Partial<Record<string, unknown>>) => {
    const r = validerAvantage(champs(autres));
    return r.ok ? null : r.erreur;
  };
  assert.equal(erreur({ titre: "  " }), "Donnez un titre à l'avantage.");
  assert.equal(erreur({ titre: "x".repeat(121) }), "Le titre ne doit pas dépasser 120 caractères.");
  assert.equal(erreur({ categorie: "cadeau" }), "Choisissez une catégorie.");
  assert.equal(erreur({ categorie: null }), "Choisissez une catégorie.");
  assert.equal(erreur({ description: "x".repeat(2001) }), "La description ne doit pas dépasser 2000 caractères.");
  assert.equal(erreur({ code: "x".repeat(61) }), "Le code promo ne doit pas dépasser 60 caractères.");
  for (const lien of ["http://site.fr", "javascript:alert(1)", "https://site fr", "site.fr", "https://localhost", "data:text/html,x"]) {
    assert.equal(erreur({ lien }), "Le lien doit être une adresse complète commençant par https://", lien);
  }
  assert.equal(erreur({ finLe: "30/06/2027" }), "Date de fin invalide.");
});

test("liens : https seulement, nom du site pour le bouton", () => {
  assert.equal(lienSur("https://example.fr/a?b=1"), "https://example.fr/a?b=1");
  assert.equal(lienSur("javascript:alert(1)"), null);
  assert.equal(lienSur("http://example.fr"), null);
  assert.equal(lienSur(null), null);
  assert.equal(lienSur(`https://example.fr/${"a".repeat(500)}`), null, "trop long");
  assert.equal(siteDuLien("https://www.example.fr/offre"), "example.fr");
  assert.equal(siteDuLien("javascript:x"), null);
});

test("validité : sans fin, ou jusqu'au dernier jour inclus", () => {
  assert.equal(estValable({ valid_until: null }, "2027-01-10"), true);
  assert.equal(estValable({ valid_until: "2027-01-10" }, "2027-01-10"), true, "dernier jour inclus");
  assert.equal(estValable({ valid_until: "2027-01-09" }, "2027-01-10"), false);
  assert.equal(phraseFin("2027-06-30"), "Jusqu'au 30 juin 2027");
  assert.equal(phraseFin(null), null);
});

test("catégories : mêmes codes que la base, regroupement dans l'ordre, catégories vides omises", () => {
  const sql = readFileSync("supabase/migrations/20261226000026_avantages.sql", "utf8");
  const codes = CATEGORIES.map((c) => c.code);
  assert.ok(sql.includes(`category in (${codes.map((c) => `'${c}'`).join(", ")})`), "contrainte de la table");
  const groupes = parCategorie([
    { id: "1", category: "bon_plan" },
    { id: "2", category: "reduction" },
    { id: "3", category: "bon_plan" },
  ] as const);
  assert.deepEqual(
    groupes.map((g) => [g.code, g.avantages.map((a) => a.id)]),
    [["reduction", ["2"]], ["bon_plan", ["1", "3"]]],
  );
  assert.equal(libelleCategorie("loisirs"), "Loisirs");
  assert.equal(libelleCategorie("inconnu"), "Avantage");
});

test("carte d'un avantage : lien d'offre dans un nouvel onglet, sans opener ni referrer, lien vérifié", () => {
  const t = readFileSync("src/components/avantages/carte-avantage.tsx", "utf8");
  assert.match(t, /href=\{lien\}\s+target="_blank"\s+rel="noopener noreferrer"/);
  assert.match(t, /const lien = lienSur\(a\.url\)/);
});
