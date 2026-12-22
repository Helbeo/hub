// Écrans de Kollex gardés dans le navigateur (src/lib/kollex/fraicheur.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AGE_MAX_MS, VIE_ECRAN, ageEcran, creerHorloge } from "../../src/lib/kollex/fraicheur.ts";

const T0 = Date.parse("2026-12-22T17:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

test("horloge : une heure tirée d'un vieil écran ne dérègle pas le compte à rebours", () => {
  const h = creerHorloge();
  const avance = 600_000; // téléphone en avance de 10 min
  assert.equal(h.observer(iso(T0), T0 + avance), -avance, "page fraîche");
  assert.equal(h.observer(iso(T0), T0 + avance + 240_000), -avance, "même page, 4 min plus tard");
  assert.equal(h.observer(iso(T0 + 300_000), T0 + avance + 300_000), -avance, "page relue");
  assert.equal(h.recaler(iso(T0), T0 + 2 * avance), -2 * avance, "horloge du téléphone changée : recalée");
});

test("âge d'un écran : en heure du serveur ; un écran qui vient d'arriver n'est jamais relu (pas de boucle)", () => {
  const h = creerHorloge();
  const ecart = h.observer(iso(T0), T0 - 5_000);
  assert.equal(ageEcran(iso(T0), T0 - 5_000, ecart), 0);
  assert.ok(ageEcran(iso(T0), T0 + 60_000, ecart) > AGE_MAX_MS);
  const plusTard = T0 + 90_000;
  assert.ok(ageEcran(iso(plusTard), plusTard, h.observer(iso(plusTard), plusTard)) <= AGE_MAX_MS);
});

test("durée de vie : assez longue pour que Next.js prépare les onglets avec leurs données (5 min au moins)", () => {
  assert.ok(VIE_ECRAN.stale >= 300 && VIE_ECRAN.expire >= 300 && VIE_ECRAN.revalidate > 0);
});

test("chaque écran gardé vérifie sa fraîcheur, et jamais la pioche (sa lecture fixe les paquets du jour)", () => {
  const dir = join("src", "app", "(modules)", "kollex", "(joueur)");
  for (const p of ["", "collection", "classement", "profil", "echanges", "joueurs", "notifications"]) {
    const t = readFileSync(join(dir, p, "page.tsx"), "utf8");
    assert.match(t, /"use cache: private";\n\s*cacheLife\(VIE_ECRAN\);/, p);
    assert.match(t, /<EcranFrais renduA=\{renduA\}/, p);
  }
  for (const p of ["pioche", join("paquet", "ouvrir"), join("paquet", "[packId]")]) {
    assert.ok(!/^\s*"use cache/m.test(readFileSync(join(dir, p, "page.tsx"), "utf8")), p);
  }
});
