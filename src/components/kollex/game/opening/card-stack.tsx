"use client";

// Les 5 cartes de l'ouverture : sortie du paquet en éventail, pile légèrement décalée,
// retournement de la carte du dessus, départ vers la gauche (docs/phases/demande-phase3-7.md §3.4–3.5).
// Étape 3 : retournement avec épaisseur (tranche aux couleurs de la rareté), reflet qui balaie la
// face une fois, reflet holo (Épique, Légendaire, ticket d'or), reflet qui suit le doigt.
// RÈGLE : la face d'une carte (image, nom, rareté) n'est ajoutée à la page qu'au moment de son
// retournement. Avant, seul le dos (identique pour toutes) est présent ; la tranche colorée et les
// reflets n'existent qu'à partir du retournement.
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import { motion } from "motion/react";
import { HOLO_GRADIENT, tokenAlpha } from "@/lib/kollex/card-fx";
import { GameCard } from "@/components/kollex/game/game-card";
import { GoldTicketSlot } from "@/components/kollex/game/gold-ticket-slot";
import type { Rarity } from "@/lib/kollex/cards";
import type { PackCard } from "@/lib/kollex/game-data";
import { OPEN, REDUCED, REVEAL, effectFor } from "@/lib/kollex/opening/config";
import { T } from "@/lib/kollex/textes";

export type StackMode = "inside" | "fan" | "stack" | "cards";

type Props = {
  mode: StackMode;
  /** Cartes du paquet, ou null tant que la base n'a pas répondu (dos seulement). */
  cards: PackCard[] | null;
  rarities: Map<number, Rarity>;
  index: number;
  flipped: boolean;
  cardWidth: number;
  viewportWidth: number;
  reduced: boolean;
  waiting: boolean;
  /** God pack : dos dorés, les mêmes pour les 5 cartes (le paquet est déjà doré à ce moment). */
  god: boolean;
  onTap: () => void;
};

const sec = (ms: number) => ms / 1000;
const COUNT = 5;
/** Les deux faces sont décollées de la tranche (trois couches à 1 px d'écart). */
const FACE_Z = REVEAL.thicknessPx * 1.8;

/** Reflet qui suit le doigt ou la souris : position mémorisée en variables CSS (sans re-rendu). */
function followFoil(e: PointerEvent<HTMLElement>) {
  const face = e.currentTarget.querySelector<HTMLElement>("[data-foil]");
  if (!face) return;
  const r = face.getBoundingClientRect();
  if (!r.width || !r.height) return;
  face.style.setProperty("--foil-x", `${((e.clientX - r.left) / r.width) * 100}%`);
  face.style.setProperty("--foil-y", `${((e.clientY - r.top) / r.height) * 100}%`);
}

/** Tranche de la carte pendant le retournement : bords clairs, cœur plus sombre (tokens). */
function Thickness({ token }: { token: string }) {
  const edge = `color-mix(in srgb, var(${token}) 55%, var(--kl-text))`;
  const core = `color-mix(in srgb, var(${token}) 45%, var(--kl-bg))`;
  const layer = (z: number, background: string) => (
    <div className="absolute inset-px rounded-kl-card-lg" style={{ background, transform: `translateZ(${z}px)` }} />
  );
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0" style={{ transformStyle: "preserve-3d", WebkitTransformStyle: "preserve-3d" } as CSSProperties}>
      {layer(REVEAL.thicknessPx, edge)}
      {layer(0, core)}
      {layer(-REVEAL.thicknessPx, edge)}
    </div>
  );
}

export function CardStack({ mode, cards, rarities, index, flipped, cardWidth, viewportWidth, reduced, waiting, god, onTap }: Props) {
  const cardHeight = (cardWidth * 1527) / 1030;
  const spread = Math.min(OPEN.fanSpreadPx, viewportWidth * OPEN.fanSpreadVw);

  function target(i: number) {
    if (mode === "inside") return { x: 0, y: OPEN.emergeFromYPx, rotate: 0, scale: OPEN.emergeScale, opacity: 0 };
    if (mode === "fan") {
      const k = i - 2;
      return { x: k * spread, y: Math.abs(k) * OPEN.fanDropPx, rotate: k * OPEN.fanRotateStep, scale: OPEN.fanScale, opacity: 1 };
    }
    const from = mode === "cards" ? index : 0;
    if (i < from) return { x: -(viewportWidth + 350), y: 0, rotate: REVEAL.nextRotate, scale: 1, opacity: 0 };
    const n = i - from;
    return { x: n * OPEN.stackOffset.x, y: n * OPEN.stackOffset.y, rotate: n * OPEN.stackOffset.rotate, scale: 1, opacity: 1 };
  }

  function transition(i: number) {
    if (reduced) return { duration: sec(REDUCED.transitionMs) };
    if (mode === "cards" && i < index) return { duration: sec(REVEAL.nextMs), ease: "easeIn" as const };
    return { duration: sec(OPEN.cardMoveMs), ease: OPEN.cardEase, delay: mode === "fan" ? sec(i * OPEN.fanStaggerMs) : 0 };
  }

  return (
    <motion.div
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
      animate={waiting && !reduced ? { scale: [1, 1.015, 1] } : { scale: 1 }}
      transition={waiting && !reduced ? { duration: sec(OPEN.breatheMs), repeat: Infinity, ease: "easeInOut" } : { duration: 0.2 }}
      data-testid="card-stack"
      data-mode={mode}
    >
      {Array.from({ length: COUNT }, (_, i) => {
        const active = mode === "cards" && i === index;
        const card = cards?.[i];
        // Face montée seulement pour une carte retournée (ou déjà passée).
        const showFace = Boolean(card) && mode === "cards" && (i < index || (active && flipped));
        const rarity = card && !card.gold_ticket ? rarities.get(card.rarity_id) : undefined;
        const fx = effectFor(card?.gold_ticket ? "gold_ticket" : rarity?.code);
        const flipMs = reduced ? REDUCED.transitionMs : fx.flipMs;
        return (
          <motion.div
            key={i}
            className="absolute"
            style={{ width: cardWidth, height: cardHeight, zIndex: COUNT - i }}
            initial={{ x: 0, y: OPEN.emergeFromYPx, rotate: 0, scale: OPEN.emergeScale, opacity: 0 }}
            animate={target(i)}
            transition={transition(i)}
          >
            <motion.div
              role={active ? "button" : undefined}
              tabIndex={active ? 0 : -1}
              aria-hidden={active ? undefined : true}
              aria-label={active ? (flipped ? T.paquet.carteSuivante : T.paquet.carteFaceCachee(i + 1)) : undefined}
              data-testid={active ? "reveal-card" : undefined}
              data-flipped={active ? String(flipped) : undefined}
              className={active ? "pointer-events-auto h-full w-full cursor-pointer rounded-kl-card-lg outline-offset-8" : "h-full w-full"}
              style={{ perspective: 1200 }}
              whileTap={active && !reduced ? { scale: REVEAL.pressScale } : undefined}
              onClick={active ? onTap : undefined}
              onPointerMove={active && flipped ? followFoil : undefined}
              onKeyDown={active ? (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onTap(); } } : undefined}
            >
              <motion.div
                className="relative h-full w-full"
                style={{ transformStyle: "preserve-3d", WebkitTransformStyle: "preserve-3d" } as CSSProperties}
                initial={false}
                animate={reduced ? { rotateY: 0 } : { rotateY: showFace ? 180 : 0, rotate: showFace ? 0 : REVEAL.flipTilt * (active ? 1 : 0) }}
                transition={{ duration: sec(flipMs), ease: REVEAL.flipEase }}
              >
                {/* Dos (identique pour toutes les cartes) */}
                {/* Tranche : seulement à partir du retournement (sa couleur dit la rareté) */}
                {showFace && !reduced ? <Thickness token={fx.edgeToken} /> : null}
                <motion.div
                  className="absolute inset-0"
                  style={{ backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden", transform: reduced ? undefined : `translateZ(${FACE_Z}px)` }}
                  animate={{ opacity: reduced && showFace ? 0 : 1 }}
                  transition={{ duration: sec(REDUCED.transitionMs) }}
                >
                  <GameCard variant="back" size="lg" god={god} />
                </motion.div>
                {/* Face : ajoutée au retournement seulement */}
                {showFace && card ? (
                  <div
                    className="absolute inset-0"
                    style={{ backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden", transform: reduced ? undefined : `rotateY(180deg) translateZ(${FACE_Z}px)` }}
                    data-testid="revealed-face"
                  >
                    <motion.div
                      className="relative h-full w-full"
                      data-foil
                      initial={reduced ? { opacity: 0 } : false}
                      animate={{ opacity: 1 }}
                      transition={{ duration: sec(REDUCED.transitionMs) }}
                    >
                      {card.gold_ticket ? <GoldTicketSlot size="lg" ticket={card} /> : <GameCard card={card} rarity={rarity} size="lg" isNew={card.is_new} />}
                      {active ? <FaceLights holo={fx.holo} reduced={reduced} /> : null}
                    </motion.div>
                  </div>
                ) : null}
              </motion.div>
            </motion.div>
          </motion.div>
        );
      })}
    </motion.div>
  );
}

/** Reflets de la carte révélée : un balayage blanc (une fois), un balayage holo pour les
 *  raretés hautes, et le reflet qui suit le doigt. Animations réduites : pas de balayage. */
function FaceLights({ holo, reduced }: { holo: boolean; reduced: boolean }) {
  const sweep = (image: string, opacity: number) => (
    <motion.div
      className="absolute inset-y-0 -left-full w-[300%]"
      style={{ backgroundImage: image }}
      initial={{ x: "0%", opacity: 0 }}
      animate={{ x: "66%", opacity: [0, opacity, 0] }}
      transition={{ duration: sec(REVEAL.sheenMs), delay: sec(REVEAL.sheenDelayMs), ease: "easeOut" }}
    />
  );
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-kl-card-lg mix-blend-screen">
      {reduced ? null : sweep(`linear-gradient(115deg, transparent 40%, ${tokenAlpha("--kl-text", REVEAL.sheenAlpha)} 50%, transparent 60%)`, 1)}
      {reduced || !holo ? null : sweep(HOLO_GRADIENT, REVEAL.holoAlpha)}
      <div
        className="absolute inset-0"
        style={{ background: `radial-gradient(ellipse at var(--foil-x, 28%) var(--foil-y, 15%), ${tokenAlpha("--kl-text", REVEAL.foilAlpha)}, transparent 48%)` }}
      />
    </div>
  );
}
