"use client";

// Vue en grand des cartes du récapitulatif (phase 3.7, étape 3 ; docs/phases/demande-phase3-7.md §3.6) :
// fond encre voilé ; glisser à gauche ou à droite (seuil 28 px), flèches à l'écran ou au clavier
// pour passer d'une carte à l'autre (petit glissement de 200 ms) ; toucher sans glisser, Échap
// ou la croix pour fermer. Réglages : src/lib/opening/config.ts (RECAP).
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { GameCard } from "@/components/kollex/game/game-card";
import { GoldTicketSlot } from "@/components/kollex/game/gold-ticket-slot";
import { RarityChip } from "@/components/kollex/ui/rarity-chip";
import { StatusChip } from "@/components/kollex/ui/status-chip";
import type { Rarity } from "@/lib/kollex/cards";
import type { PackCard } from "@/lib/kollex/game-data";
import { REDUCED, RECAP } from "@/lib/kollex/opening/config";
import { play } from "@/lib/kollex/opening/opening-audio";
import { swipeAction, wrapIndex } from "@/lib/kollex/opening/recap";
import { T } from "@/lib/kollex/textes";

const arrowClass =
  "grid size-11 shrink-0 place-items-center rounded-kl-pill border border-kl-line-strong bg-kl-surface-2 text-kl-text transition-colors hover:bg-kl-surface";

export function RecapViewer({
  cards,
  rarities,
  index,
  onIndex,
  reduced,
}: {
  cards: PackCard[];
  rarities: Map<number, Rarity>;
  index: number | null;
  onIndex: (i: number | null) => void;
  reduced: boolean;
}) {
  const [dir, setDir] = useState(0); // −1 : précédente, +1 : suivante (sens du petit glissement)
  const start = useRef<{ x: number; y: number } | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const open = index !== null;
  const count = cards.length;

  const go = (step: 1 | -1) => {
    if (index === null) return;
    setDir(step);
    play("slide"); // sans effet si le son n'a pas été débloqué (récapitulatif rechargé)
    onIndex(wrapIndex(index + step, count));
  };

  useEffect(() => {
    if (open) dialog.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onIndex(null);
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  });

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    start.current = { x: e.clientX, y: e.clientY };
  }
  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const action = swipeAction(e.clientX - s.x, e.clientY - s.y);
    if (action === "next") go(1);
    else if (action === "prev") go(-1);
    else if (action === "close") onIndex(null);
  }
  // Les boutons ne déclenchent ni glissement ni fermeture.
  const own = { onPointerDown: (e: PointerEvent) => e.stopPropagation(), onPointerUp: (e: PointerEvent) => e.stopPropagation() };

  const card = index === null ? null : cards[index];
  const rarity = card && !card.gold_ticket ? rarities.get(card.rarity_id) : undefined;
  const slide = (reduced ? REDUCED.transitionMs : RECAP.slideMs) / 1000;

  return (
    <AnimatePresence>
      {card && index !== null ? (
        <motion.div
          key="viewer"
          ref={dialog}
          role="dialog"
          aria-modal="true"
          aria-label={T.paquet.vueEnGrand}
          tabIndex={-1}
          data-testid="recap-viewer"
          data-scene="sombre"
          className="fixed inset-0 z-50 flex touch-none flex-col items-center justify-center gap-4 bg-kl-bg/95 px-4 pt-[calc(4rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] outline-none backdrop-blur-sm select-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: slide }}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (start.current = null)}
        >
          <button type="button" {...own} onClick={() => onIndex(null)} aria-label={T.paquet.fermerVue} className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-4 grid size-11 place-items-center rounded-kl-pill bg-kl-surface-2 text-kl-text">
            <X className="size-5" aria-hidden />
          </button>

          <div className="flex w-full items-center justify-center gap-2 sm:gap-6">
            <button type="button" {...own} onClick={() => go(-1)} aria-label={T.paquet.cartePrecedente} className={arrowClass} data-testid="viewer-prev">
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <motion.div
              key={index}
              className="w-[min(calc(100vw-8.5rem),500px,calc((100dvh-13rem)*1030/1527))] shrink-0"
              initial={reduced ? { opacity: 0 } : { opacity: 0, x: dir * RECAP.slidePx }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: slide, ease: "easeOut" }}
              data-testid="viewer-card"
              data-index={index}
            >
              {card.gold_ticket ? <GoldTicketSlot ticket={card} size="lg" /> : <GameCard card={card} rarity={rarity} size="lg" isNew={card.is_new} />}
            </motion.div>
            <button type="button" {...own} onClick={() => go(1)} aria-label={T.paquet.carteSuivanteVue} className={arrowClass} data-testid="viewer-next">
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </div>

          <div className="flex flex-col items-center gap-1.5 text-center" aria-live="polite">
            <p className="font-display text-[20px] font-bold">{card.name}</p>
            <div className="flex items-center gap-2">
              {card.gold_ticket ? <StatusChip tone="accent">{T.paquet.ticketOr}</StatusChip> : <RarityChip rarity={rarity} />}
              <span className="text-[13px] font-medium text-kl-muted tabular">{T.paquet.vuePosition(index + 1, count)}</span>
            </div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
