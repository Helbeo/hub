import type { Rarity } from "@/lib/kollex/cards";
import { cn } from "@/lib/utils";

// Pastille de rareté (docs/DESIGN.md §3.3 et §6) : symbole + nom lus dans la table `rarities`,
// couleur choisie d'après rarities.code (jamais d'après le nom affiché). Code inconnu → style Commune.
const TONE: Record<string, string> = {
  common: "bg-chip-common-bg text-chip-common-fg",
  uncommon: "bg-chip-uncommon-bg text-chip-uncommon-fg",
  rare: "bg-chip-rare-bg text-chip-rare-fg",
  epic: "bg-chip-epic-bg text-chip-epic-fg",
  legendary: "bg-chip-legendary-bg text-chip-legendary-fg",
};

export function rarityTone(code: string | null | undefined): string {
  return (code && TONE[code]) || TONE.common;
}

/** Symbole et nom de rareté, lus dans la table `rarities`. */
export function RarityChip({ rarity, className }: { rarity: Rarity | null | undefined; className?: string }) {
  if (!rarity) return null;
  return (
    <span
      data-rarity={rarity.code}
      className={cn(
        "relative inline-flex items-center gap-1 overflow-hidden whitespace-nowrap rounded-kl-pill px-2.5 py-1 text-[13px] leading-none font-semibold",
        rarityTone(rarity.code),
        className,
      )}
    >
      {rarity.code === "legendary" ? (
        // Seule la Légendaire a droit au dégradé (or → or clair → violet), en liseré discret.
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-px [background:var(--kl-rarity-legendary-foil)]" />
      ) : null}
      <span aria-hidden>{rarity.symbol}</span>
      {rarity.name}
    </span>
  );
}
