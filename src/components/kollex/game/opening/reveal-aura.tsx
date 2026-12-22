"use client";

// Aura derrière la carte qui vient d'être retournée (docs/phases/demande-phase3-7.md §3.5) :
// halo de la couleur de la rareté et rayons tournants (dégradé conique masqué en cercle).
// Commune et Peu commune : aucune aura. Elle n'est montée qu'APRÈS le retournement : rien ne
// trahit la rareté avant (règle 3). Animations réduites : pas de rotation des rayons.
// Réglages : src/lib/opening/config.ts (RARITY_EFFECTS, REVEAL).
import { motion } from "motion/react";
import { tokenAlpha } from "@/lib/kollex/card-fx";
import { REDUCED, REVEAL, type RarityEffect } from "@/lib/kollex/opening/config";

export function RevealAura({ fx, cardWidth, reduced }: { fx: RarityEffect; cardWidth: number; reduced: boolean }) {
  if (!fx.auraToken) return null;
  const token = fx.auraToken;
  const fade = (reduced ? REDUCED.transitionMs : REVEAL.auraFadeMs) / 1000;
  const halo = cardWidth * REVEAL.auraSize;
  const rays = cardWidth * REVEAL.raysSize;
  const [on, off] = REVEAL.raysStripeDeg;

  return (
    <motion.div
      aria-hidden
      data-testid="reveal-aura"
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: fade }}
    >
      <div
        className="absolute rounded-kl-pill"
        style={{
          width: halo,
          height: halo,
          background: `radial-gradient(circle, ${tokenAlpha(token, fx.auraOpacity)}, transparent 65%)`,
        }}
      />
      {fx.rays ? (
        <div
          className="absolute"
          style={{
            width: rays,
            height: rays,
            opacity: fx.raysOpacity,
            background: `repeating-conic-gradient(from 0deg, ${tokenAlpha(token, REVEAL.raysAlpha * 2)} 0deg ${on}deg, transparent ${on}deg ${off}deg)`,
            maskImage: "radial-gradient(circle, black, transparent 68%)",
            WebkitMaskImage: "radial-gradient(circle, black, transparent 68%)",
            animation: reduced ? undefined : `kl-rays-spin ${fx.raysTurnMs}ms linear infinite`,
          }}
        />
      ) : null}
    </motion.div>
  );
}
