// Petites annonces (migration 29) : règles pures (src/lib/annonces-regles.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cheminPhoto,
  filtrerParCategorie,
  formatPrix,
  lireAnnonce,
  lireMur,
  lirePrix,
  photoDuCse,
  photoDuMembre,
  prixPourChamp,
  titreVitrine,
  trierVitrine,
  typeImage,
  validerAnnonce,
  type Annonce,
} from "../../src/lib/annonces-regles.ts";

const ORG = "11111111-1111-4111-8111-111111111111";
const MOI = "22222222-2222-4222-8222-222222222222";
const AUTRE = "33333333-3333-4333-8333-333333333333";
const PHOTO = "44444444-4444-4444-8444-444444444444";

test("prix saisi en euros → centimes ; vide = non indiqué ; erreurs", () => {
  assert.deepEqual(lirePrix(""), { ok: true, valeur: null });
  assert.deepEqual(lirePrix("   "), { ok: true, valeur: null });
  assert.deepEqual(lirePrix("0"), { ok: true, valeur: 0 });
  assert.deepEqual(lirePrix("25"), { ok: true, valeur: 2500 });
  assert.deepEqual(lirePrix("12,5"), { ok: true, valeur: 1250 });
  assert.deepEqual(lirePrix("12.50 €"), { ok: true, valeur: 1250 });
  assert.deepEqual(lirePrix("1 200 €"), { ok: true, valeur: 120000 });
  assert.deepEqual(lirePrix("1 200"), { ok: true, valeur: 120000 });
  assert.deepEqual(lirePrix("100000"), { ok: true, valeur: 10000000 });
  assert.equal(lirePrix("100001").ok, false, "plus de 100 000 €");
  for (const mauvais of ["-5", "abc", "12,345", "1e3", "12,"]) assert.equal(lirePrix(mauvais).ok, false, mauvais);
});

test("prix affiché et prix dans le champ", () => {
  assert.equal(formatPrix(null), "Prix non indiqué");
  assert.equal(formatPrix(0), "À donner");
  assert.equal(formatPrix(2500).replace(/\s/g, " "), "25 €");
  assert.equal(formatPrix(1250).replace(/\s/g, " "), "12,50 €");
  assert.equal(formatPrix(120000).replace(/\s/g, " "), "1 200 €");
  assert.equal(prixPourChamp(null), "");
  assert.equal(prixPourChamp(2500), "25");
  assert.equal(prixPourChamp(1250), "12,50");
  for (const c of [0, 99, 1250, 2500, 120000]) assert.deepEqual(lirePrix(prixPourChamp(c)), { ok: true, valeur: c }, `aller-retour ${c}`);
});

test("saisie d'une annonce : nettoyage et mêmes règles que save_listing", () => {
  const base = { titre: "  Poussette   trio ", description: " Très bon état.\r\n ", prix: "120", categorie: "enfants", lieu: " Lyon ", contact: "", lien: "", photos: [] };
  const r = validerAnnonce(base);
  assert.ok(r.ok);
  assert.deepEqual(r.valeur, {
    titre: "Poussette trio", description: "Très bon état.", prixCentimes: 12000, categorie: "enfants",
    lieu: "Lyon", contact: null, lienOrigine: null, photos: [],
  });
  const defaut = validerAnnonce({ ...base, categorie: "" });
  assert.ok(defaut.ok && defaut.valeur.categorie === "autre", "catégorie par défaut");
  assert.deepEqual(validerAnnonce({ ...base, titre: "ab" }), { ok: false, erreur: "Le titre doit faire entre 3 et 100 caractères." });
  assert.deepEqual(validerAnnonce({ ...base, titre: "x".repeat(101) }), { ok: false, erreur: "Le titre doit faire entre 3 et 100 caractères." });
  assert.deepEqual(validerAnnonce({ ...base, categorie: "armes" }), { ok: false, erreur: "Catégorie inconnue." });
  assert.deepEqual(validerAnnonce({ ...base, description: "x".repeat(4001) }), { ok: false, erreur: "La description ne doit pas dépasser 4 000 caractères." });
  assert.equal(validerAnnonce({ ...base, prix: "douze" }).ok, false);
  for (const lien of ["javascript:alert(1)", "ftp://x.fr/a", "https://a b.fr", "https://" + "x".repeat(500)]) {
    assert.deepEqual(validerAnnonce({ ...base, lien }), { ok: false, erreur: "Lien de l'annonce d'origine invalide." }, lien);
  }
  const avecLien = validerAnnonce({ ...base, lien: " https://www.leboncoin.fr/ad/bebe/123 " });
  assert.ok(avecLien.ok && avecLien.valeur.lienOrigine === "https://www.leboncoin.fr/ad/bebe/123");
  assert.deepEqual(validerAnnonce({ ...base, photos: Array(9).fill("x") }), { ok: false, erreur: "Huit photos au plus." });
});

test("photos : dossier du CSE puis du membre, type d'après le contenu", () => {
  const chemin = cheminPhoto(ORG, MOI, PHOTO, "jpg");
  assert.equal(chemin, `${ORG}/${MOI}/${PHOTO}.jpg`);
  assert.ok(photoDuMembre(chemin, ORG, MOI));
  assert.ok(!photoDuMembre(chemin, ORG, AUTRE), "dossier d'un autre membre");
  assert.ok(!photoDuMembre(chemin, AUTRE, MOI), "dossier d'un autre CSE");
  assert.ok(!photoDuMembre(`${ORG}/${MOI}/../${PHOTO}.jpg`, ORG, MOI));
  assert.ok(!photoDuMembre(`${ORG}/${MOI}/${PHOTO}.gif`, ORG, MOI));
  assert.ok(!photoDuMembre(`${ORG}/${MOI}/${PHOTO}.jpg/x`, ORG, MOI));
  assert.ok(photoDuCse(chemin, ORG));
  assert.ok(!photoDuCse(chemin, AUTRE));
  assert.ok(!photoDuCse(`${ORG}/${PHOTO}.jpg`, ORG), "pas de photo à la racine du CSE");
  assert.equal(typeImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), "jpg");
  assert.equal(typeImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), "png");
  assert.equal(typeImage(new TextEncoder().encode("RIFF0000WEBPVP8 ")), "webp");
  assert.equal(typeImage(new TextEncoder().encode("<svg onload=alert(1)>")), null, "SVG refusé");
});

const ligne = (o: Record<string, unknown> = {}) => ({
  id: PHOTO, title: "Vélo", description: null, price_cents: 5000, category: "loisirs", location: null, contact: null,
  source_url: null, photos: [], status: "disponible", created_at: "2026-12-09T10:00:00Z", seller_id: AUTRE, seller: "Marie", mine: false, ...o,
});

test("lecture des réponses de la base", () => {
  const a = lireAnnonce(ligne());
  assert.ok(a);
  assert.equal(a.titre, "Vélo");
  assert.equal(a.vendeur, "Marie");
  assert.equal(lireAnnonce(ligne({ status: "bof" })), null);
  assert.equal(lireAnnonce(ligne({ id: "x" })), null);
  assert.equal(lireAnnonce(ligne({ category: "inconnue" }))?.categorie, "autre");
  const mur = lireMur({ is_admin: true, me: MOI, seller: null, listings: [ligne()] });
  assert.ok(mur && mur.estAdmin && mur.annonces.length === 1 && mur.vendeur === null);
  assert.equal(lireMur({ me: MOI, listings: [ligne({ id: 3 })] }), null, "annonce mal formée : réponse refusée");
  assert.deepEqual(lireMur({ me: MOI, seller: { id: AUTRE, name: "Marie" }, listings: [] })?.vendeur, { id: AUTRE, nom: "Marie" });
});

test("vitrine et mur : tri, filtre, titre", () => {
  const annonces = [ligne({ status: "vendu" }), ligne({ status: "reserve", category: "mode" }), ligne()].map((l) => lireAnnonce(l) as Annonce);
  const { enVente, vendues } = trierVitrine(annonces);
  assert.equal(enVente.length, 2);
  assert.equal(vendues.length, 1);
  assert.equal(filtrerParCategorie(annonces, "mode").length, 1);
  assert.equal(filtrerParCategorie(annonces, null).length, 3);
  assert.equal(titreVitrine("Marie", false), "La vitrine de Marie");
  assert.equal(titreVitrine("Marie", true), "Ma vitrine");
});
