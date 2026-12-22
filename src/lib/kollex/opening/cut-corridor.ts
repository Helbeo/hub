// Logique du geste de découpe du paquet (reprise de « CorridorCut », maquette de référence).
// Positions en fraction du paquet : x = 0 bord gauche, 1 bord droit ; y = 0 haut, 1 bas.
// Ce fichier n'importe rien : il est testé seul (tests/unit/cut-corridor.test.ts).

export type CutPoint = { x: number; y: number };

export type CutSettings = {
  corridor: { minX: number; maxX: number; minY: number; maxY: number };
  startMaxX: number;
  slices: number;
  doneX: number;
  doneCoverage: number;
};

export type MoveResult = { invalid: true } | { complete: true; progress: 1 } | { progress: number };

export class CorridorCut {
  active = false;
  complete = false;
  progress = 0;
  points: CutPoint[] = [];
  private covered = new Set<number>();
  private last: CutPoint | null = null;

  private readonly s: CutSettings;

  constructor(settings: CutSettings) {
    this.s = settings;
  }

  reset() {
    this.active = false;
    this.complete = false;
    this.progress = 0;
    this.points = [];
    this.covered = new Set();
    this.last = null;
  }

  inside(p: CutPoint): boolean {
    const c = this.s.corridor;
    return Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= c.minX && p.x <= c.maxX && p.y >= c.minY && p.y <= c.maxY;
  }

  /** Début du geste : refusé hors du couloir ou trop loin du bord gauche. */
  start(p: CutPoint): boolean {
    this.reset();
    if (!this.inside(p) || p.x > this.s.startMaxX) return false;
    this.active = true;
    // Départ sur le paquet : le tracé part du bord gauche, à la hauteur du doigt. Départ avant le
    // bord (retouche 12) : rien n'est tracé tant que le doigt n'a pas atteint le paquet.
    this.points = p.x >= 0 ? [{ x: 0, y: p.y }, p] : [p];
    this.last = p;
    this.cover(0, p.x);
    return true;
  }

  private cover(a: number, b: number) {
    const n = this.s.slices;
    const from = Math.max(0, Math.floor(Math.min(a, b) * n));
    const to = Math.min(n - 1, Math.floor(Math.max(a, b) * n));
    for (let i = from; i <= to; i++) this.covered.add(i);
    this.progress = this.covered.size / n;
  }

  move(p: CutPoint): MoveResult {
    if (!this.active || !this.last) return { invalid: true };
    if (!this.inside(p)) {
      this.reset();
      return { invalid: true };
    }
    this.cover(this.last.x, p.x);
    this.last = p;
    this.points.push(p);
    if (p.x >= this.s.doneX && this.progress >= this.s.doneCoverage) {
      this.complete = true;
      this.active = false;
      this.progress = 1;
      this.points.push({ x: 1, y: p.y });
      return { complete: true, progress: 1 };
    }
    return { progress: this.progress };
  }

  /** Doigt relâché : le geste est annulé s'il n'est pas terminé. */
  release() {
    if (!this.complete) this.reset();
  }
}

/**
 * Partie du tracé visible sur le paquet (retouche 12) : les points avant le bord gauche sont
 * retirés et le trait commence exactement là où le doigt entre sur le paquet (point calculé sur
 * le bord, entre le dernier point dehors et le premier point dedans).
 */
export function visibleTrace(points: CutPoint[]): CutPoint[] {
  const out: CutPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < 0) continue;
    const prev = points[i - 1];
    if (out.length === 0 && prev && prev.x < 0) {
      const t = -prev.x / (p.x - prev.x);
      out.push({ x: 0, y: prev.y + t * (p.y - prev.y) });
    }
    out.push(p);
  }
  return out;
}

/**
 * Allège un tracé pour la forme finale sans changer sa forme visible : on garde le premier
 * et le dernier point, on retire les points à moins de `minPx` du précédent gardé, puis on
 * en garde au plus `max` (répartis régulièrement). Seuls les points de 0 à 1 en largeur
 * (sur le paquet) sont gardés, comme dans la maquette.
 */
export function simplifyTrace(points: CutPoint[], size: { w: number; h: number }, minPx: number, max: number): CutPoint[] {
  const onPack = points.filter((p) => p.x >= 0 && p.x <= 1);
  if (onPack.length <= 2) return onPack;
  const kept: CutPoint[] = [onPack[0]];
  for (let i = 1; i < onPack.length - 1; i++) {
    const a = kept[kept.length - 1];
    const b = onPack[i];
    if (Math.hypot((b.x - a.x) * size.w, (b.y - a.y) * size.h) >= minPx) kept.push(b);
  }
  kept.push(onPack[onPack.length - 1]);
  if (kept.length <= max) return kept;
  const out: CutPoint[] = [];
  for (let i = 0; i < max; i++) out.push(kept[Math.round((i * (kept.length - 1)) / (max - 1))]);
  return out;
}

const pct = (v: number) => `${Math.round(v * 10000) / 100}%`;

/** Formes de découpe (clip-path) : haut = bord supérieur + tracé à l'envers ; corps = tracé + bas. */
export function cutShapes(trace: CutPoint[]): { top: string; body: string } {
  const pts = trace.map((p) => `${pct(Math.max(0, Math.min(1, p.x)))} ${pct(p.y)}`);
  return {
    top: `polygon(0% 0%, 100% 0%, ${[...pts].reverse().join(", ")})`,
    body: `polygon(${pts.join(", ")}, 100% 100%, 0% 100%)`,
  };
}

/** Formes avant la découpe : ligne droite à la hauteur de la déchirure. */
export function straightShapes(tearLine: number): { top: string; body: string } {
  return cutShapes([{ x: 0, y: tearLine }, { x: 1, y: tearLine }]);
}
