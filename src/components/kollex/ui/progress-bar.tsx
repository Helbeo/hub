import type { Rarity } from "@/lib/kollex/cards";
import { cn } from "@/lib/utils";

// Barres de progression (docs/DESIGN.md §6) : piste surface 2 de 8 px, remplissage or.

export function ProgressBar({
  value,
  max,
  label,
  className,
}: {
  value: number;
  max: number;
  /** Nom lu par les lecteurs d'écran (ex. « Jetons »). */
  label: string;
  className?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn("h-(--kl-progress-h) w-full overflow-hidden rounded-kl-pill bg-kl-surface-2", className)}
    >
      <div className="h-full rounded-kl-pill bg-kx-or transition-[width] duration-500" style={{ width: `${pct}%` }} />
    </div>
  );
}

const SEGMENT: Record<string, string> = {
  common: "bg-rarity-common",
  uncommon: "bg-rarity-uncommon",
  rare: "bg-rarity-rare",
  epic: "bg-rarity-epic",
  legendary: "[background:var(--kl-rarity-legendary-foil)]",
};

/** Répartition par rareté : un segment par rareté, à sa couleur, sur la piste surface 2. */
export function RarityBreakdown({
  parts,
  total,
  label,
  className,
}: {
  parts: { rarity: Rarity; count: number }[];
  /** Taille de la piste (ex. nombre de cartes du catalogue). */
  total: number;
  label: string;
  className?: string;
}) {
  const sum = parts.reduce((s, p) => s + p.count, 0);
  const base = Math.max(total, sum, 1);
  const text = parts.map((p) => `${p.rarity.name} : ${p.count}`).join(", ");
  return (
    <div
      role="img"
      aria-label={`${label} — ${text}`}
      className={cn("flex h-(--kl-progress-h) w-full gap-px overflow-hidden rounded-kl-pill bg-kl-surface-2", className)}
    >
      {parts
        .filter((p) => p.count > 0)
        .map((p) => (
          <div
            key={p.rarity.code}
            data-rarity={p.rarity.code}
            className={cn("h-full", SEGMENT[p.rarity.code] ?? SEGMENT.common)}
            style={{ width: `${(p.count / base) * 100}%` }}
          />
        ))}
    </div>
  );
}
