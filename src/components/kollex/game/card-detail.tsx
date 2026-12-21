"use client";

// Vue en grand d'une carte du classeur (par-dessus la page).
// Carte manquante : silhouette, numéro, rareté et catégorie seulement.
import { useEffect, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { GameCard } from "@/components/kollex/game/game-card";
import { RarityChip } from "@/components/kollex/ui/rarity-chip";
import type { Rarity } from "@/lib/kollex/cards";
import type { CollectionCard } from "@/lib/kollex/game-data";
import { formatDateParis } from "@/lib/kollex/paris-time";
import { T } from "@/lib/kollex/textes";

export function CardDetail({ card, rarity, onClose, children }: { card: CollectionCard | null; rarity?: Rarity; onClose: () => void; children?: ReactNode }) {
  useEffect(() => {
    if (!card) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [card, onClose]);

  return (
    <AnimatePresence>
      {card ? (
        <motion.div
          key="detail"
          role="dialog"
          aria-modal="true"
          aria-label={card.name ?? T.collection.numero(card.number)}
          data-testid="card-detail"
          // Défilable et centrée « sans couper » : sur un petit écran, rien ne sort hors d'atteinte.
          className="fixed inset-0 z-50 flex flex-col items-center justify-center-safe gap-4 overflow-y-auto overscroll-contain bg-kl-bg/95 px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(4rem+env(safe-area-inset-top))]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label={T.collection.fermer}
            className="absolute right-4 top-[calc(1rem+env(safe-area-inset-top))] grid size-11 place-items-center rounded-kl-pill bg-kl-surface-2 text-kl-text"
          >
            <X className="size-5" aria-hidden />
          </button>

          <motion.div
            // Avec des boutons sous la carte (échange), la carte se règle sur la hauteur de l'écran.
            className={children ? "w-[max(9rem,min(78vw,340px,calc((100dvh-21rem)*0.6745)))] shrink-0" : "w-[min(78vw,340px)] shrink-0"}
            initial={{ scale: 0.85, y: 20 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            {card.copies > 0 ? (
              <GameCard card={{ number: card.number, name: card.name ?? "", image_path: card.image_path ?? null, rarity_id: card.rarity_id }} rarity={rarity} size="lg" preload />
            ) : (
              <GameCard variant="silhouette" size="lg" card={{ number: card.number, name: "", image_path: null, rarity_id: card.rarity_id }} />
            )}
          </motion.div>

          <div className="flex flex-col items-center gap-1.5 text-center text-kl-text" onClick={(e) => e.stopPropagation()}>
            <p className="font-display text-[22px] font-bold">{card.copies > 0 ? card.name : T.collection.pasObtenue}</p>
            <div className="flex flex-wrap items-center justify-center gap-2 text-[13px] font-medium text-kl-muted">
              <RarityChip rarity={rarity} />
              <span>{card.category}</span>
              <span>· {T.collection.numero(card.number)}</span>
            </div>
            {card.copies > 0 ? (
              <>
                <p className="text-sm text-kl-text-2 tabular">{T.collection.exemplaires(card.copies)}</p>
                {card.first_obtained_at ? <p className="text-[13px] text-kl-muted">{T.collection.obtenueLe(formatDateParis(card.first_obtained_at))}</p> : null}
              </>
            ) : null}
            {children ? <div className="mt-2 flex w-[min(78vw,340px)] flex-col items-stretch gap-2">{children}</div> : null}
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
