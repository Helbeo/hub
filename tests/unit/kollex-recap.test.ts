// Kollex (K4a) : test repris de Kollex (tests/unit/recap.test.ts), sur le code copié dans src/lib/kollex.
// Tests du récapitulatif de l'ouverture (phase 3.7, étape 3) : éventail et gestes de la vue en grand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fanPose, swipeAction, wrapIndex } from "../../src/lib/kollex/opening/recap.ts";
import { RECAP } from "../../src/lib/kollex/opening/config.ts";

test("éventail : de −5° à +5°, carte du milieu droite et en haut", () => {
  assert.deepEqual(fanPose(0), { rotate: -RECAP.fanRotate, y: 2 * RECAP.fanDropPx });
  assert.deepEqual(fanPose(2), { rotate: 0, y: 0 });
  assert.deepEqual(fanPose(4), { rotate: RECAP.fanRotate, y: 2 * RECAP.fanDropPx });
  assert.equal(fanPose(1).rotate, -RECAP.fanRotate / 2);
});

test("vue en grand : glisser au-delà du seuil change de carte", () => {
  assert.equal(swipeAction(-RECAP.swipeThresholdPx, 0), "next");
  assert.equal(swipeAction(-80, 10), "next");
  assert.equal(swipeAction(RECAP.swipeThresholdPx + 1, -5), "prev");
});

test("vue en grand : toucher sans glisser ferme, geste vertical ne fait rien", () => {
  assert.equal(swipeAction(0, 0), "close");
  assert.equal(swipeAction(RECAP.swipeThresholdPx - 1, 3), "close");
  assert.equal(swipeAction(5, 120), "none");
  assert.equal(swipeAction(40, 90), "none");
});

test("vue en grand : passage en boucle d'une carte à l'autre", () => {
  assert.equal(wrapIndex(5, 5), 0);
  assert.equal(wrapIndex(-1, 5), 4);
  assert.equal(wrapIndex(2, 5), 2);
});
