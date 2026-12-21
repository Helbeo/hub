"use client";

// Particules de l'ouverture (docs/phases/demande-phase3-7.md §3.8) : UNE seule couche <canvas>,
// au-dessus de la scène, qui ne capte aucun toucher.
//   • gerbes (ouverture du paquet, révélation d'une carte, récapitulatif) : vitesse aléatoire,
//     légère gravité, durée de vie variable, une particule sur cinq en petite croix scintillante ;
//   • poussières or qui montent lentement, pendant l'écran d'ouverture seulement (option `dust`).
// Couleurs : uniquement des tokens (--kl-…), lus à l'exécution sur le canvas lui-même : aucune
// couleur n'est écrite dans le code. La boucle d'animation ne tourne que s'il y a quelque chose
// à dessiner, et s'arrête quand l'onglet est caché. Réglages : src/lib/opening/config.ts (PARTICLES).
import { useEffect, useRef, type RefObject } from "react";
import { PARTICLES, REDUCED } from "@/lib/kollex/opening/config";

export type ParticleBurst = {
  count: number;
  /** Couleurs : noms de tokens (ex. "--kx-or"). */
  tokens: string[];
  /** Gerbe plus vive (or : Légendaire, ticket d'or, ouverture). */
  strong?: boolean;
  /** Point de départ, en pixels de la fenêtre. Par défaut : centre, à 45 % de la hauteur. */
  x?: number;
  y?: number;
};

export type ParticleHandle = { burst: (b: ParticleBurst) => void };

type P = { x: number; y: number; vx: number; vy: number; life: number; decay: number; size: number; color: string; spark: boolean; dust: boolean };

const rand = (min: number, max: number) => min + Math.random() * (max - min);

export function ParticleLayer({
  handleRef,
  dust = false,
  reduced = false,
  className = "pointer-events-none fixed inset-0 z-[60]",
}: {
  handleRef: RefObject<ParticleHandle | null>;
  dust?: boolean;
  reduced?: boolean;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dustRef = useRef(dust && !reduced);

  useEffect(() => {
    dustRef.current = dust && !reduced;
  }, [dust, reduced]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const pen = canvas?.getContext("2d");
    if (!canvas || !pen) return;

    let w = 0;
    let h = 0;
    let parts: P[] = [];
    let frame = 0;
    let last = 0;
    const colors = new Map<string, string>();
    const color = (token: string) => {
      let c = colors.get(token);
      if (!c) {
        c = getComputedStyle(canvas).getPropertyValue(token).trim();
        colors.set(token, c);
      }
      return c;
    };

    function resize() {
      if (!canvas || !pen) return;
      w = window.innerWidth;
      h = window.innerHeight;
      const d = Math.min(window.devicePixelRatio || 1, PARTICLES.maxDpr);
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
      pen.setTransform(d, 0, 0, d, 0, 0);
    }

    function tick(t: number) {
      if (!pen) return;
      const dt = Math.min((t - last) / 16.67, 2) || 1;
      last = t;
      pen.clearRect(0, 0, w, h);
      if (dustRef.current && Math.random() < PARTICLES.dustChance && parts.filter((p) => p.dust).length < PARTICLES.dustMax) {
        parts.push({
          x: Math.random() * w, y: h + 5, vx: rand(-0.075, 0.075), vy: rand(-0.7, -0.3), life: 0.5, decay: 0.0008,
          size: Math.random() * 1.5, color: color(PARTICLES.dustToken), spark: false, dust: true,
        });
      }
      parts = parts.filter((p) => p.life > 0 && p.y > -20);
      for (const p of parts) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (!p.dust) p.vy += PARTICLES.gravity * dt;
        p.life -= p.decay * dt;
        pen.globalAlpha = Math.max(0, p.life);
        pen.fillStyle = p.color;
        if (p.spark) {
          pen.fillRect(p.x - p.size * 2, p.y - 1, p.size * 4, 2);
          pen.fillRect(p.x - 1, p.y - p.size * 2, 2, p.size * 4);
        } else {
          pen.beginPath();
          pen.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          pen.fill();
        }
      }
      pen.globalAlpha = 1;
      // Rien à dessiner (et pas de poussières) : la boucle s'arrête.
      frame = parts.length > 0 || dustRef.current ? requestAnimationFrame(tick) : 0;
    }

    function start() {
      if (!frame && !document.hidden) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }

    function onVisibility() {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else start();
    }

    handleRef.current = {
      burst({ count, tokens, strong = false, x, y }) {
        const n = reduced ? Math.min(count, REDUCED.maxParticles) : count;
        const ox = x ?? w / 2;
        const oy = y ?? h * 0.45;
        const palette = tokens.map(color).filter(Boolean);
        if (palette.length === 0) return;
        const speed = strong ? PARTICLES.strongSpeed : PARTICLES.speed;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2;
          const s = rand(speed[0], speed[1]);
          parts.push({
            x: ox, y: oy, vx: Math.cos(a) * s, vy: Math.sin(a) * s - PARTICLES.lift, life: 1,
            decay: rand(PARTICLES.decay[0], PARTICLES.decay[1]), size: rand(PARTICLES.size[0], PARTICLES.size[1]),
            color: palette[i % palette.length], spark: i % PARTICLES.sparkEvery === 0, dust: false,
          });
        }
        start();
      },
    };

    resize();
    start();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      handleRef.current = null;
    };
  }, [handleRef, reduced]);

  // Les poussières (re)démarrent la boucle si elle était arrêtée.
  useEffect(() => {
    if (dust && !reduced) handleRef.current?.burst({ count: 0, tokens: [PARTICLES.dustToken] });
  }, [dust, reduced, handleRef]);

  return <canvas ref={canvasRef} aria-hidden className={className} style={{ width: "100%", height: "100%" }} data-testid="particles" />;
}
