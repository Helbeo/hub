// Kollex (K4a) : test repris de Kollex (tests/unit/cut-corridor.test.ts), sur le code copié dans src/lib/kollex.
// Tests du geste de découpe du paquet (phase 3.7). Lancés par « npm run test:unit » et à chaque build.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CorridorCut, cutShapes, simplifyTrace, visibleTrace, type CutPoint } from "../../src/lib/kollex/opening/cut-corridor.ts";
import { CUT } from "../../src/lib/kollex/opening/config.ts";

const cut = () => new CorridorCut(CUT);

/** Trace une suite de points ; renvoie le dernier résultat. */
function trace(c: CorridorCut, pts: CutPoint[]) {
  let r: ReturnType<CorridorCut["move"]> = { progress: 0 };
  for (const p of pts) {
    r = c.move(p);
    if ("invalid" in r || "complete" in r) return r;
  }
  return r;
}

/** Ligne ondulée de x0 à x1, dans le couloir. */
function wave(x0: number, x1: number, n = 80): CutPoint[] {
  return Array.from({ length: n }, (_, i) => {
    const x = x0 + ((x1 - x0) * (i + 1)) / n;
    return { x, y: 0.108 + 0.05 * Math.sin(i / 5) };
  });
}

test("départ au milieu du paquet : refusé", () => {
  const c = cut();
  assert.equal(c.start({ x: 0.5, y: 0.1 }), false);
  assert.equal(c.active, false);
});

test("départ hors du couloir (trop bas) : refusé", () => {
  assert.equal(cut().start({ x: 0.05, y: 0.4 }), false);
});

test("geste ondulé de gauche à droite : découpe réussie, tracé conservé", () => {
  const c = cut();
  assert.equal(c.start({ x: 0.02, y: 0.1 }), true);
  const pts = wave(0.02, 1.02);
  const r = trace(c, pts);
  assert.ok("complete" in r);
  assert.equal(c.complete, true);
  // Les points tracés sont gardés tels quels (forme réelle du geste).
  assert.deepEqual(c.points[1], { x: 0.02, y: 0.1 });
  assert.ok(c.points.some((p) => Math.abs(p.y - 0.108) > 0.03), "le tracé n'est pas droit");
});

test("sortie du couloir pendant le geste : tout est effacé", () => {
  const c = cut();
  c.start({ x: 0.02, y: 0.1 });
  trace(c, wave(0.02, 0.4, 30));
  const r = c.move({ x: 0.45, y: 0.5 });
  assert.ok("invalid" in r);
  assert.equal(c.progress, 0);
  assert.equal(c.points.length, 0);
});

test("arrêt à 60 % puis relâchement : pas d'ouverture", () => {
  const c = cut();
  c.start({ x: 0.02, y: 0.1 });
  const r = trace(c, wave(0.02, 0.6, 40));
  assert.ok(!("complete" in r));
  assert.ok(c.progress < 0.95);
  c.release();
  assert.equal(c.complete, false);
  assert.equal(c.points.length, 0);
});

test("sauter d'un bond au bord droit compte les tranches traversées (comme la maquette)", () => {
  const c = cut();
  c.start({ x: 0.01, y: 0.1 });
  const r = c.move({ x: 0.99, y: 0.12 });
  assert.ok("complete" in r);
});

test("ligne droite (clavier) : réussie", () => {
  const c = cut();
  c.start({ x: 0, y: CUT.tearLine });
  let r: ReturnType<CorridorCut["move"]> = { progress: 0 };
  for (let i = 1; i <= 60 && !("complete" in r); i++) r = c.move({ x: i / 60, y: CUT.tearLine });
  assert.ok("complete" in r);
});

test("formes de découpe : le bord du haut reprend les points tracés à l'envers", () => {
  const pts = [{ x: 0, y: 0.1 }, { x: 0.5, y: 0.15 }, { x: 1, y: 0.12 }];
  const { top, body } = cutShapes(pts);
  assert.equal(top, "polygon(0% 0%, 100% 0%, 100% 12%, 50% 15%, 0% 10%)");
  assert.equal(body, "polygon(0% 10%, 50% 15%, 100% 12%, 100% 100%, 0% 100%)");
});

test("allègement : premier et dernier points gardés, au plus 150 points", () => {
  const pts = [{ x: 0, y: 0.1 }, ...wave(0, 1, 1000), { x: 1, y: 0.1 }];
  const s = simplifyTrace(pts, { w: 300, h: 500 }, CUT.simplifyMinPx, CUT.maxPoints);
  assert.ok(s.length <= CUT.maxPoints);
  assert.deepEqual(s[0], pts[0]);
  assert.deepEqual(s[s.length - 1], pts[pts.length - 1]);
});

test("retouche 6 : le geste peut commencer avant le bord gauche du paquet", () => {
  const c = cut();
  assert.equal(c.start({ x: -0.4, y: CUT.tearLine }), true);
  const pts: CutPoint[] = [];
  for (let i = 0; i <= 60; i++) pts.push({ x: -0.4 + (1.4 * i) / 60, y: CUT.tearLine + 0.02 * Math.sin(i / 5) });
  const r = trace(c, pts);
  assert.ok("complete" in r, "découpe réussie en partant de −40 %");
  const far = cut();
  assert.equal(far.start({ x: -0.6, y: CUT.tearLine }), false, "trop loin à gauche : hors du couloir");
});

test("retouche 12 : rien n'est tracé avant le bord gauche ; le trait commence à l'entrée sur le paquet", () => {
  const c = cut();
  c.start({ x: -0.3, y: 0.05 });
  c.move({ x: -0.1, y: 0.15 });
  assert.deepEqual(visibleTrace(c.points), [], "doigt encore à côté du paquet : aucun trait");
  c.move({ x: 0.1, y: 0.15 });
  const shown = visibleTrace(c.points);
  assert.equal(shown.length, 2);
  assert.deepEqual(shown[0], { x: 0, y: 0.15 }, "entrée sur le bord, à la hauteur du geste (pas au départ du doigt)");
  assert.ok(shown.every((p) => p.x >= 0));
  // Départ sur le paquet : comportement d'avant (trait depuis le bord, à la hauteur du doigt).
  const d = cut();
  d.start({ x: 0.05, y: 0.1 });
  assert.deepEqual(visibleTrace(d.points)[0], { x: 0, y: 0.1 });
});
