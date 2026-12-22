"use client";

// Le paquet de l'ouverture : flottement, approche, zone de découpe, découpe au doigt qui suit
// le tracé réel, puis envol du haut et chute du paquet vidé (docs/phases/demande-phase3-7.md §3.1–3.4).
// Le dessin est superposé deux fois (haut et corps), chacun découpé par un clip-path construit
// à partir des points du geste. Réglages : src/lib/opening/config.ts.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { motion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { PackVisual } from "@/components/kollex/brand/pack-visual";
import { PACK_FX, packHalo, tokenAlpha } from "@/lib/kollex/card-fx";
import { APPROACH, CUT, OPEN, REDUCED, SEALED } from "@/lib/kollex/opening/config";
import { CorridorCut, cutShapes, simplifyTrace, straightShapes, visibleTrace, type CutPoint } from "@/lib/kollex/opening/cut-corridor";
import { T } from "@/lib/kollex/textes";

export type PackStage = "sealed" | "approach" | "ready" | "opening" | "gone";
export type CutHint = "start" | "restart" | null;

type Props = {
  stage: PackStage;
  god: boolean;
  width: number;
  scale: number;
  reduced: boolean;
  onTap: () => void;
  onCutComplete: () => void;
  onHint: (hint: CutHint) => void;
  /** Avancement de la découpe (0 à 1), appelé sans re-rendu à chaque mouvement. */
  onProgress: (progress: number) => void;
};

const STRAIGHT = straightShapes(CUT.tearLine);
const sec = (ms: number) => ms / 1000;

export function TearPack({ stage, god, width, scale, reduced, onTap, onCutComplete, onHint, onProgress }: Props) {
  const height = (width * 5) / 3;
  const boxRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const liftRef = useRef<HTMLDivElement>(null);
  const traceRef = useRef<SVGPathElement>(null);
  const glowRef = useRef<SVGPathElement>(null);
  const cut = useRef(new CorridorCut(CUT));
  const pointer = useRef<number | null>(null);
  const frame = useRef(0);
  const keyStart = useRef(0);
  const [shapes, setShapes] = useState(STRAIGHT);
  const [cutting, setCutting] = useState(false);

  const ready = stage === "ready";
  const opening = stage === "opening" || stage === "gone";
  const zoomed = stage !== "sealed";

  // ---------------------------------------------------------------- dessin du trait
  function draw() {
    frame.current = 0;
    const c = cut.current;
    const shown = visibleTrace(c.points); // rien avant le bord gauche du paquet (retouche 12)
    const d = shown.length
      ? "M" + shown.map((p) => `${(Math.max(0, Math.min(1, p.x)) * width).toFixed(1)},${(p.y * height).toFixed(1)}`).join(" L")
      : "";
    traceRef.current?.setAttribute("d", d);
    glowRef.current?.setAttribute("d", d);
    if (liftRef.current) {
      liftRef.current.style.transform = `translateY(${-CUT.liftPx * c.progress}px) rotate(${CUT.liftRotate * c.progress}deg)`;
    }
    onProgress(c.progress);
  }
  function scheduleDraw() {
    if (!frame.current) frame.current = requestAnimationFrame(draw);
  }
  function resetStroke(hint: CutHint) {
    cut.current.reset();
    pointer.current = null;
    keyStart.current = 0;
    setCutting(false);
    scheduleDraw();
    onHint(hint);
  }
  function finish() {
    const c = cut.current;
    pointer.current = null;
    keyStart.current = 0;
    setCutting(false);
    if (frame.current) cancelAnimationFrame(frame.current);
    draw();
    setShapes(cutShapes(simplifyTrace(visibleTrace(c.points), { w: width, h: height }, CUT.simplifyMinPx, CUT.maxPoints)));
    onCutComplete();
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // ---------------------------------------------------------------- geste (doigt, souris, stylet)
  function toPoint(e: { clientX: number; clientY: number }): CutPoint {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }
  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!ready || pointer.current !== null || keyStart.current) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    if (!cut.current.start(toPoint(e))) {
      onHint("start");
      return;
    }
    pointer.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setCutting(true);
    onHint(null);
    scheduleDraw();
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (stage === "sealed" && e.pointerType === "mouse" && !reduced && tiltRef.current) {
      const r = e.currentTarget.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      tiltRef.current.style.transform = `perspective(900px) rotateY(${x * 2 * SEALED.tiltX}deg) rotateX(${-y * 2 * SEALED.tiltY}deg)`;
      return;
    }
    if (!ready || pointer.current !== e.pointerId) return;
    e.preventDefault();
    const native = e.nativeEvent;
    const samples = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
    for (const s of samples.length ? samples : [native]) {
      const r = cut.current.move(toPoint(s));
      if ("invalid" in r) return resetStroke("restart");
      if ("complete" in r) return finish();
    }
    scheduleDraw();
  }
  function onPointerEnd(e: PointerEvent<HTMLDivElement>) {
    if (pointer.current !== e.pointerId) return;
    if (ready && !cut.current.complete) resetStroke("restart");
    pointer.current = null;
  }
  function onPointerLeave() {
    if (stage === "sealed" && tiltRef.current) tiltRef.current.style.transform = "";
  }

  // ---------------------------------------------------------------- clavier
  function keyTick(now: number) {
    if (!keyStart.current) return;
    const x = Math.min(1, (now - keyStart.current) / CUT.keyboardMs);
    const r = cut.current.move({ x, y: CUT.tearLine });
    if ("complete" in r) return finish();
    if ("invalid" in r) return resetStroke("restart");
    draw();
    requestAnimationFrame(keyTick);
  }
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (stage === "sealed" && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      onTap();
      return;
    }
    if (!ready || e.key !== " ") return;
    e.preventDefault();
    if (e.repeat || keyStart.current || pointer.current !== null) return;
    cut.current.start({ x: 0, y: CUT.tearLine });
    keyStart.current = performance.now();
    setCutting(true);
    onHint(null);
    requestAnimationFrame(keyTick);
  }
  function onKeyUp(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== " " || !keyStart.current) return;
    if (!cut.current.complete) resetStroke("restart");
  }

  // ---------------------------------------------------------------- mouvements du paquet
  const approachMs = reduced ? REDUCED.approachMs : APPROACH.ms;
  const anchor =
    stage === "sealed"
      ? reduced
        ? { scale: 1, y: 0, rotate: 0, opacity: 1 }
        : { scale: 1, opacity: 1, y: [0, -SEALED.floatUpPx, 0], rotate: [SEALED.floatRotate[0], SEALED.floatRotate[1], SEALED.floatRotate[0]] }
      : stage === "gone"
        ? { scale: scale * OPEN.packFall.scale, y: OPEN.packFall.y, rotate: OPEN.packFall.rotate, opacity: 0 }
        : { scale, y: 0, rotate: 0, opacity: 1 };
  const anchorTransition =
    stage === "sealed"
      ? reduced
        ? { duration: sec(REDUCED.transitionMs) }
        : {
            y: { duration: sec(SEALED.floatMs), repeat: Infinity, ease: "easeInOut" as const },
            rotate: { duration: sec(SEALED.floatMs), repeat: Infinity, ease: "easeInOut" as const },
            default: { duration: 0.4 },
          }
      : stage === "gone"
        ? { duration: sec(reduced ? REDUCED.transitionMs : OPEN.packFall.ms), ease: "easeIn" as const }
        : { duration: sec(approachMs), ease: APPROACH.ease };

  const halo = god ? PACK_FX.godHalo : PACK_FX.halo;
  const flyMs = reduced ? REDUCED.transitionMs : OPEN.topFly.ms;

  return (
    <motion.div
      className="relative"
      style={{ width, height }}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={anchor}
      transition={anchorTransition}
      data-testid="pack-anchor"
    >
      <div ref={tiltRef} className="relative h-full w-full transition-transform duration-200 ease-out">
        {/* Halo diffus ; il pulse à l'ouverture */}
        <motion.div
          aria-hidden
          className="pointer-events-none absolute -inset-x-[80%] -inset-y-[35%]"
          style={{ background: packHalo(halo) }}
          animate={opening && !reduced ? { opacity: [0.7, 1, 0.7], scale: [1, 1.08, 1] } : { opacity: 1, scale: 1 }}
          transition={opening && !reduced ? { duration: 1, repeat: Infinity, ease: "easeInOut" } : { duration: 0.4 }}
        />
        {/* Lumière qui sort de l'ouverture */}
        <motion.div
          aria-hidden
          className="pointer-events-none absolute right-[-10%] left-[-10%] top-[4%] h-[45%] blur-[10px]"
          style={{
            transformOrigin: "50% 70%",
            background: `radial-gradient(ellipse at 50% 70%, ${tokenAlpha("--kl-text", 0.95)} 0, ${tokenAlpha("--kx-or-clair", 0.75)} 15%, ${tokenAlpha("--kx-or", 0.2)} 45%, transparent 70%)`,
          }}
          initial={{ opacity: 0 }}
          animate={opening ? { opacity: 1, y: "-30%", scale: OPEN.mouthLight.scale } : { opacity: 0, y: 0, scale: 1 }}
          transition={{
            delay: opening ? sec(OPEN.mouthLight.delayMs) : 0,
            opacity: { duration: sec(OPEN.mouthLight.fadeInMs), delay: opening ? sec(OPEN.mouthLight.delayMs) : 0 },
            duration: sec(OPEN.mouthLight.riseMs),
          }}
        />

        <div
          ref={boxRef}
          role="button"
          tabIndex={stage === "sealed" || ready ? 0 : -1}
          aria-label={stage === "sealed" ? T.paquet.paquetAria : T.paquet.decoupeAria}
          aria-disabled={opening || undefined}
          data-testid="sealed-pack"
          data-stage={stage}
          className="relative h-full w-full select-none outline-offset-8"
          style={{ touchAction: zoomed ? "none" : "manipulation", cursor: stage === "sealed" ? "pointer" : ready ? "crosshair" : "default", WebkitUserSelect: "none" }}
          onClick={stage === "sealed" ? onTap : undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onPointerLeave={onPointerLeave}
          onKeyDown={onKeyDown}
          onKeyUp={onKeyUp}
          onContextMenu={(e) => e.preventDefault()}
        >
          {/* Corps du paquet (sous la déchirure) */}
          <div className="absolute inset-0" style={{ clipPath: shapes.body, WebkitClipPath: shapes.body }} data-testid="pack-body">
            {/* Pas d'ombre portée ici : le clip-path la couperait net le long des côtés pincés. */}
            <PackVisual god={god} />
          </div>
          {/* Haut du paquet : se soulève pendant le geste, puis s'envole */}
          <motion.div
            className="absolute inset-0"
            style={{ transformOrigin: `50% ${CUT.tearLine * 100}%` }}
            animate={opening ? { x: OPEN.topFly.x, y: OPEN.topFly.y, rotate: OPEN.topFly.rotate, opacity: 0 } : { x: 0, y: 0, rotate: 0, opacity: 1 }}
            transition={opening ? { duration: sec(flyMs), ease: OPEN.topFly.ease, opacity: { duration: sec(reduced ? REDUCED.transitionMs : OPEN.topFly.fadeMs) } } : { duration: 0 }}
          >
            <div ref={liftRef} className="absolute inset-0" style={{ transformOrigin: `100% ${CUT.tearLine * 100}%` }}>
              <div className="absolute inset-0" style={{ clipPath: shapes.top, WebkitClipPath: shapes.top }} data-testid="pack-top" data-clip={shapes.top}>
                <PackVisual god={god} />
              </div>
            </div>
          </motion.div>

          {/* Zone de découpe : ligne lumineuse, point de départ, flèche */}
          <CutZone visible={ready} cutting={cutting} reduced={reduced} />

          {/* Zone invisible qui capte le doigt sur tout le couloir, y compris AVANT le bord gauche
              du paquet : on peut commencer le geste à côté du paquet, sans viser (retouche 6). */}
          {ready ? (
            <div
              aria-hidden
              data-testid="cut-hit-zone"
              className="absolute"
              style={{
                left: `${CUT.corridor.minX * 100}%`,
                width: `${(CUT.corridor.maxX - CUT.corridor.minX) * 100}%`,
                top: `${CUT.corridor.minY * 100}%`,
                height: `${(CUT.corridor.maxY - CUT.corridor.minY) * 100}%`,
                touchAction: "none",
                cursor: "crosshair",
              }}
            />
          ) : null}

          {/* Trait tracé en direct */}
          <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${width} ${height}`}>
            <defs>
              <filter id="kl-trace-glow" x="-20%" y="-200%" width="140%" height="500%">
                <feGaussianBlur stdDeviation={CUT.traceGlowPx / 3} />
              </filter>
            </defs>
            <path ref={glowRef} fill="none" strokeWidth={CUT.traceGlowPx} strokeLinecap="round" strokeLinejoin="round" style={{ stroke: "var(--kl-text)", opacity: opening ? 0 : 0.8 }} filter="url(#kl-trace-glow)" />
            <path ref={traceRef} fill="none" strokeWidth={CUT.traceWidthPx} strokeLinecap="round" strokeLinejoin="round" style={{ stroke: "var(--kl-text)", opacity: opening ? 0 : 1, transition: "opacity .3s" }} data-testid="cut-trace" />
          </svg>
        </div>
      </div>
    </motion.div>
  );
}

/** Ligne lumineuse (or clair et blanc), point de départ qui pulse, flèche discrète. */
function CutZone({ visible, cutting, reduced }: { visible: boolean; cutting: boolean; reduced: boolean }) {
  return (
    <div
      aria-hidden
      data-testid="cut-zone"
      data-visible={visible || undefined}
      className="pointer-events-none absolute inset-x-0"
      style={{
        top: `${CUT.tearLine * 100}%`,
        opacity: visible ? 1 : 0,
        transition: `opacity ${reduced ? REDUCED.transitionMs : APPROACH.cutZoneFadeMs}ms`,
      }}
    >
      {/* Ligne */}
      <div className="absolute inset-x-[2%] -translate-y-1/2" style={{ opacity: cutting ? 0.35 : 1, transition: "opacity .3s" }}>
        <div className="absolute -inset-y-[4px] inset-x-0 rounded-kl-pill blur-[5px]" style={{ background: `linear-gradient(90deg, ${tokenAlpha("--kx-or-clair", 0.6)}, ${tokenAlpha("--kl-text", 0.7)}, ${tokenAlpha("--kx-or-clair", 0.6)})` }} />
        <div className="relative h-[3px] overflow-hidden rounded-kl-pill" style={{ background: `linear-gradient(90deg, var(--kx-or-clair), var(--kl-text), var(--kx-or-clair))`, boxShadow: `0 0 7px 2px ${tokenAlpha("--kl-text", 0.6)}` }}>
          {!reduced ? (
            <span
              className="absolute inset-y-0 left-0 w-1/5"
              style={{ background: `linear-gradient(90deg, transparent, var(--kl-text), transparent)`, animation: `kl-guide-sheen ${APPROACH.guideSheenMs}ms ease-in-out infinite` }}
            />
          ) : null}
        </div>
      </div>
      {/* Point de départ (à gauche) */}
      <span className="absolute -left-[13px] top-0 grid size-[18px] -translate-y-1/2 place-items-center rounded-kl-pill border border-kl-text/70">
        {!reduced ? <span className="absolute inset-0 rounded-kl-pill border border-kl-text" style={{ animation: `kl-start-pulse ${APPROACH.startPulseMs}ms ease-out infinite` }} /> : null}
        <span className="size-[7px] rounded-kl-pill bg-kl-text" style={{ boxShadow: `0 0 9px ${tokenAlpha("--kl-text", 0.9)}` }} />
      </span>
      {/* Flèche (à droite) */}
      <ChevronRight className="absolute -right-[22px] top-0 size-5 -translate-y-1/2 text-kl-text-2" />
    </div>
  );
}
