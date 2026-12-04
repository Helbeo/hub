// Codes collectifs et affiche QR (T5d) : statut, type, places, compteur, QR relu.
import { test } from "node:test";
import assert from "node:assert/strict";
import decodeQR from "qr/decode.js";
import {
  AVERTISSEMENT_COLLECTIF,
  PLACES_PAR_DEFAUT,
  compteurUtilisations,
  statutInvitation,
  typeInvitation,
  validerPlaces,
} from "../../src/lib/invitations.ts";
import { qrSvg } from "../../src/lib/qr.ts";

const T = new Date("2026-12-04T10:00:00Z");
const base = { expires_at: "2026-12-20T00:00:00Z", used_at: null, revoked_at: null };

test("statut d'un code collectif : complet quand toutes les places sont prises", () => {
  assert.equal(statutInvitation({ ...base, max_uses: 200 }, T, 37), "active");
  assert.equal(statutInvitation({ ...base, max_uses: 200 }, T, 200), "complet");
  assert.equal(statutInvitation({ ...base, max_uses: 2, revoked_at: "2026-12-01T00:00:00Z" }, T, 2), "revoquee");
  assert.equal(statutInvitation({ ...base, max_uses: 2, expires_at: "2026-12-01T00:00:00Z" }, T, 1), "expiree");
  // Usage unique : inchangé (T5c).
  assert.equal(statutInvitation({ ...base, max_uses: 1, used_at: "2026-12-01T00:00:00Z" }, T, 1), "utilisee");
  assert.equal(statutInvitation(base, T), "active");
});

test("type : nominative, code individuel, code collectif", () => {
  assert.equal(typeInvitation({ email: "a@b.fr", max_uses: 1 }), "nominative");
  assert.equal(typeInvitation({ email: null, max_uses: 1 }), "code");
  assert.equal(typeInvitation({ email: null }), "code");
  assert.equal(typeInvitation({ email: null, max_uses: 200 }), "collectif");
});

test("places d'un code collectif : 200 par défaut, de 2 à 2000", () => {
  assert.equal(PLACES_PAR_DEFAUT, 200);
  assert.deepEqual(validerPlaces("200"), { ok: true, places: 200 });
  assert.deepEqual(validerPlaces(" 2 "), { ok: true, places: 2 });
  assert.deepEqual(validerPlaces("2000"), { ok: true, places: 2000 });
  for (const bad of ["1", "0", "2001", "-5", "12.5", "1e3", "", null, "deux cents"]) {
    assert.equal(validerPlaces(bad).ok, false, String(bad));
  }
  assert.equal(compteurUtilisations(37, 200), "37 / 200 utilisations");
  assert.equal(AVERTISSEMENT_COLLECTIF,
    "Toute personne qui voit ce code pourra rejoindre votre CSE. Limitez le nombre d'utilisations et la durée, et surveillez la liste des membres qui l'ont utilisé.");
});

test("QR de l'affiche : relu, il donne exactement le lien d'adhésion", () => {
  const lien = "https://demo-b.hub.example/rejoindre?code=DEMB-2345";
  const { taille, chemin } = qrSvg(lien);
  assert.match(chemin, /^(M\d+ \d+h\d+v1h-\d+z)+$/, "un seul chemin SVG, sans autre contenu");
  // Rendu en image (8 pixels par module, blanc autour), puis lecture par le décodeur.
  const echelle = 8;
  const cote = taille * echelle;
  const data = new Uint8Array(cote * cote * 4).fill(255);
  for (const [, x, y, l] of chemin.matchAll(/M(\d+) (\d+)h(\d+)/g)) {
    for (let py = Number(y) * echelle; py < (Number(y) + 1) * echelle; py++) {
      for (let px = Number(x) * echelle; px < (Number(x) + Number(l)) * echelle; px++) {
        data.fill(0, (py * cote + px) * 4, (py * cote + px) * 4 + 3);
      }
    }
  }
  assert.equal(decodeQR({ width: cote, height: cote, data }), lien);
});
