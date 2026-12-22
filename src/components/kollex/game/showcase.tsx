// Vitrine d'un joueur : ses 3 cartes les plus rares (DESIGN.md §11.1).
// La plus rare au centre, un peu plus grande. Rien n'est calculé côté base : tri d'affichage.
import Link from "next/link";
import { GameCard } from "@/components/kollex/game/game-card";
import { Panel } from "@/components/kollex/ui/card";
import { Overline } from "@/components/kollex/ui/typography";
import type { Rarity } from "@/lib/kollex/cards";
import type { CollectionCard } from "@/lib/kollex/game-data";
import { cn } from "@/lib/utils";

export function Showcase({ title, cards, rarities, href, className }: { title: string; cards: CollectionCard[]; rarities: Rarity[]; href: string; className?: string }) {
  const byId = new Map(rarities.map((r) => [r.id, r]));
  const best = cards
    .filter((c) => c.copies > 0 && c.name)
    .sort((a, b) => b.rarity_id - a.rarity_id || (b.first_obtained_at ?? "").localeCompare(a.first_obtained_at ?? ""))
    .slice(0, 3);
  if (best.length === 0) return null;
  // Ordre d'affichage : 2e, 1re, 3e.
  const shown = [best[1], best[0], best[2]].filter(Boolean) as CollectionCard[];

  return (
    <Panel className={cn("kl-panel-feature px-(--card-spacing)", className)} data-testid="showcase">
      <Overline as="h2">{title}</Overline>
      <Link href={href} className="flex items-end justify-center gap-3 rounded-kl-control pb-1">
        {shown.map((c, i) => {
          const center = c === best[0];
          return (
            <div
              key={c.card_id}
              className={cn("kl-rise kl-lift", center ? "w-[34%] max-w-40" : "w-[27%] max-w-32", !center && (i === 0 ? "-rotate-3" : "rotate-3"))}
              style={{ "--i": center ? 0 : i + 1 } as React.CSSProperties}
            >
              <GameCard card={{ number: c.number, name: c.name ?? "", image_path: c.image_path ?? null, rarity_id: c.rarity_id }} rarity={byId.get(c.rarity_id)} />
            </div>
          );
        })}
      </Link>
    </Panel>
  );
}
