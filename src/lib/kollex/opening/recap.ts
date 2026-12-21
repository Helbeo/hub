// Logique pure du récapitulatif (phase 3.7, étape 3), sans React : testée seule
// (tests/unit/recap.test.ts). Réglages : src/lib/opening/config.ts (RECAP).
import { RECAP } from "./config.ts";

/** Éventail léger sur ordinateur : rotation de −5° à +5°, cartes du bord un peu plus bas. */
export function fanPose(index: number, count = 5): { rotate: number; y: number } {
  const mid = (count - 1) / 2;
  const k = mid === 0 ? 0 : (index - mid) / mid; // −1 à +1
  return { rotate: k * RECAP.fanRotate, y: Math.abs(index - mid) * RECAP.fanDropPx };
}

/**
 * Vue en grand : que faire d'un geste qui se termine ?
 *   glissé vers la gauche au-delà du seuil → carte suivante ;
 *   vers la droite → carte précédente ;
 *   sinon (toucher sans glisser) → fermer.
 */
export function swipeAction(dx: number, dy: number, threshold = RECAP.swipeThresholdPx): "next" | "prev" | "close" | "none" {
  if (Math.abs(dx) >= threshold && Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? "next" : "prev";
  if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return "close";
  return "none"; // geste surtout vertical : on ne fait rien
}

/** Carte suivante ou précédente, en boucle. */
export function wrapIndex(i: number, count: number): number {
  return ((i % count) + count) % count;
}
