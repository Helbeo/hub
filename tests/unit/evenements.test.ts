// Événements du CSE (migration 20) : règles de saisie, contrôle des images, dates.
// La base revérifie tout : supabase/tests/27_evenements.test.sql.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cheminImage,
  dateEvenement,
  dateHeureParis,
  imageDuCse,
  pastilleDate,
  phraseInscrits,
  typeImage,
  validerEvenement,
} from "../../src/lib/evenements-regles.ts";

const base = { titre: " Repas de Noël ", date: "2026-12-20", heure: "19:30", lieu: " Salle des fêtes ", description: "  ", inscriptions: "on" };

test("saisie valide : texte nettoyé, description vide = aucune, case cochée = inscriptions ouvertes", () => {
  const r = validerEvenement(base);
  assert.deepEqual(r, {
    ok: true,
    valeur: { titre: "Repas de Noël", date: "2026-12-20", heure: "19:30", lieu: "Salle des fêtes", description: null, inscriptions: true },
  });
  const sansCase = validerEvenement({ ...base, inscriptions: null });
  assert.equal(sansCase.ok && sansCase.valeur.inscriptions, false);
  const desc = validerEvenement({ ...base, description: "  Ligne 1\r\nLigne 2  " });
  assert.equal(desc.ok && desc.valeur.description, "Ligne 1\nLigne 2");
});

test("saisie refusée : titre, lieu, date, heure, longueurs", () => {
  const erreur = (champs: Partial<typeof base>) => {
    const r = validerEvenement({ ...base, ...champs });
    return r.ok ? null : r.erreur;
  };
  assert.equal(erreur({ titre: "   " }), "Donnez un titre à l'événement.");
  assert.equal(erreur({ titre: "x".repeat(121) }), "Le titre ne doit pas dépasser 120 caractères.");
  assert.equal(erreur({ lieu: "" }), "Indiquez le lieu de l'événement.");
  assert.equal(erreur({ lieu: "x".repeat(201) }), "Le lieu ne doit pas dépasser 200 caractères.");
  assert.equal(erreur({ date: "20/12/2026" }), "Indiquez la date et l'heure de l'événement.");
  assert.equal(erreur({ heure: "25:00" }), "Indiquez la date et l'heure de l'événement.");
  assert.equal(erreur({ description: "x".repeat(2001) }), "La description ne doit pas dépasser 2000 caractères.");
  assert.equal(erreur({ description: "x".repeat(2000) }), null);
});

test("image : type lu dans les premiers octets, pas dans le nom", () => {
  assert.equal(typeImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0])), "jpg");
  assert.equal(typeImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), "png");
  assert.equal(typeImage(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ")), "webp");
  assert.equal(typeImage(new TextEncoder().encode("<svg xmlns=")), null, "SVG refusé (scripts possibles)");
  assert.equal(typeImage(new TextEncoder().encode("GIF89a")), null);
  assert.equal(typeImage(new Uint8Array([])), null);
});

test("image : rangée dans le dossier du CSE, et seulement lui", () => {
  const org = "11111111-1111-4111-8111-111111111111";
  const autre = "22222222-2222-4222-8222-222222222222";
  const nom = "33333333-3333-4333-8333-333333333333";
  const chemin = cheminImage(org, nom, "jpg");
  assert.equal(chemin, `${org}/${nom}.jpg`);
  assert.equal(imageDuCse(chemin, org), true);
  assert.equal(imageDuCse(chemin, autre), false, "image d'un autre CSE");
  assert.equal(imageDuCse(`${org}/../${autre}/${nom}.jpg`, org), false);
  assert.equal(imageDuCse(`${org}/${nom}.svg`, org), false);
  assert.equal(imageDuCse(null, org), false);
});

test("dates : heure de Paris, hiver comme été", () => {
  assert.deepEqual(dateHeureParis("2026-12-20T18:30:00Z"), { date: "2026-12-20", heure: "19:30" });
  assert.deepEqual(dateHeureParis("2027-07-01T22:15:00Z"), { date: "2027-07-02", heure: "00:15" });
  assert.equal(dateEvenement("2026-12-20T18:30:00Z"), "dimanche 20 décembre 2026 à 19 h 30");
  assert.deepEqual(pastilleDate("2026-12-20T18:30:00Z"), { jour: "20", mois: "déc." });
});

test("nombre d'inscrits", () => {
  assert.equal(phraseInscrits(0), "Aucun inscrit");
  assert.equal(phraseInscrits(1), "1 inscrit");
  assert.equal(phraseInscrits(12), "12 inscrits");
});
