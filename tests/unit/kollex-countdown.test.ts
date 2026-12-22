// Kollex (K4a) : test repris de Kollex (tests/unit/countdown.test.ts), sur le code copié dans src/lib/kollex.
// Compte à rebours (src/lib/countdown.ts) : il reste juste quand la page vient du cache du
// navigateur, quand l'horloge du téléphone est déréglée, et il recharge la page à minuit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { REFRESH_GUARD_MS, clockOffset, pageClockOffset, remainingMs, shouldRefresh } from "../../src/lib/kollex/countdown.ts";

const MIDNIGHT = "2026-12-01T00:00:00+01:00"; // minuit à Paris
const at = (iso: string) => Date.parse(iso);

test("mesure de l'heure du serveur : milieu de l'aller-retour", () => {
  // Téléphone en avance de 10 min ; requête partie à t, réponse 200 ms plus tard.
  const server = at("2026-11-30T23:00:00+01:00");
  const sent = server + 10 * 60_000 - 100;
  assert.equal(clockOffset(server, sent, sent + 200), -10 * 60_000);
});

test("page tirée du cache (heure de la page vieille de 25 s) : le temps restant suit l'heure mesurée, pas celle de la page", () => {
  const trueNow = at("2026-11-30T23:59:00+01:00");
  const stalePageNow = new Date(trueNow - 25_000).toISOString();
  const deviceNow = trueNow; // téléphone à l'heure
  // Avec l'heure de la page, on afficherait 25 s de trop…
  assert.equal(remainingMs(MIDNIGHT, deviceNow, pageClockOffset(stalePageNow, deviceNow)), 85_000);
  // … avec l'heure mesurée (/heure), le temps restant est exact.
  const offset = clockOffset(trueNow, deviceNow - 50, deviceNow + 50);
  assert.equal(remainingMs(MIDNIGHT, deviceNow, offset), 60_000);
});

test("horloge du téléphone déréglée (en avance ou en retard) : corrigée par la mesure", () => {
  const trueNow = at("2026-11-30T22:00:00+01:00");
  for (const skew of [-15 * 60_000, -40_000, 40_000, 3 * 3_600_000]) {
    const deviceNow = trueNow + skew;
    const offset = clockOffset(trueNow, deviceNow, deviceNow);
    assert.equal(remainingMs(MIDNIGHT, deviceNow, offset), 2 * 3_600_000, String(skew));
  }
});

test("minuit à Paris (heure d'hiver et d'été) : échéance atteinte à la seconde près, puis rechargement", () => {
  for (const [midnight, before] of [
    ["2026-12-01T00:00:00+01:00", "2026-11-30T23:59:59+01:00"],
    ["2027-07-01T00:00:00+02:00", "2027-06-30T23:59:59+02:00"],
  ]) {
    const offset = 0;
    assert.equal(remainingMs(midnight, at(before), offset), 1_000);
    assert.ok(remainingMs(midnight, at(midnight), offset) <= 0);
    assert.equal(shouldRefresh(remainingMs(midnight, at(midnight), offset), true, null, at(midnight)), true);
  }
});

test("page en cache affichée après minuit : échéance déjà passée, rechargement immédiat", () => {
  // Accueil préparé à 23:59:50, affiché à 00:00:10 : sa cible (minuit) est dépassée.
  const deviceNow = at("2026-12-01T00:00:10+01:00");
  const left = remainingMs(MIDNIGHT, deviceNow, 0);
  assert.equal(left, -10_000);
  assert.equal(shouldRefresh(left, true, null, deviceNow), true);
});

test("rechargement : jamais avant la mesure de l'heure, jamais en boucle", () => {
  const now = at("2026-12-01T00:00:01+01:00");
  assert.equal(shouldRefresh(-1_000, false, null, now), false, "heure du serveur pas encore mesurée");
  assert.equal(shouldRefresh(5_000, true, null, now), false, "échéance pas atteinte");
  assert.equal(shouldRefresh(-1_000, true, now - 1_000, now), false, "rechargement il y a 1 s");
  assert.equal(shouldRefresh(-1_000, true, now - REFRESH_GUARD_MS, now), true);
});
