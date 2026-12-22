// Kollex (K4a) : test repris de Kollex (tests/unit/opening-audio.test.ts), sur le code copié dans src/lib/kollex.
// Tests du son de l'ouverture (phase 3.7, étape 4) : choix « son coupé » mémorisé sur l'appareil.
// (Web Audio n'existe pas ici : on vérifie seulement la mémorisation et l'absence d'erreur.)
import { test } from "node:test";
import assert from "node:assert/strict";

const store = new Map<string, string>();
let broken = false;
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    getItem: (k: string) => { if (broken) throw new Error("bloqué"); return store.get(k) ?? null; },
    setItem: (k: string, v: string) => { if (broken) throw new Error("bloqué"); store.set(k, v); },
  },
};

const audio = await import("../../src/lib/kollex/opening/opening-audio.ts");
const { AUDIO } = await import("../../src/lib/kollex/opening/config.ts");

test("son activé par défaut", () => {
  assert.equal(audio.isMuted(), false);
});

test("couper le son : choix mémorisé et annoncé", () => {
  let calls = 0;
  const off = audio.subscribeMuted(() => calls++);
  audio.setMuted(true);
  assert.equal(audio.isMuted(), true);
  assert.equal(store.get(AUDIO.storageKey), "off");
  audio.setMuted(false);
  assert.equal(store.get(AUDIO.storageKey), "on");
  assert.equal(calls, 2);
  off();
});

test("stockage indisponible : aucune erreur, le choix vaut pour la visite", () => {
  broken = true;
  assert.doesNotThrow(() => audio.setMuted(true));
  assert.equal(audio.isMuted(), true);
  broken = false;
});

test("sans contexte audio : jouer, baisser ou tout arrêter ne fait rien", () => {
  assert.doesNotThrow(() => {
    audio.play("tear");
    audio.duck(2);
    audio.startMusic();
    audio.stopAll();
  });
});
