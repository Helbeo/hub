// Accueil : « Ça tire chez les collègues » — dernières belles trouvailles du CSE (DESIGN.md §11.1).
import Link from "next/link";
import { GameCard } from "@/components/kollex/game/game-card";
import { CardStackVisual } from "@/components/kollex/game/home/card-stack-visual";
import { Panel } from "@/components/kollex/ui/card";
import { RarityChip } from "@/components/kollex/ui/rarity-chip";
import { Caption } from "@/components/kollex/ui/typography";
import type { Rarity } from "@/lib/kollex/cards";
import type { ActivityItem } from "@/lib/kollex/game-data";
import { T } from "@/lib/kollex/textes";

export function ActivityFeed({ items, rarities, serverNow }: { items: ActivityItem[]; rarities: Rarity[]; serverNow: string }) {
  const byId = new Map(rarities.map((r) => [r.id, r]));
  const now = new Date(serverNow).getTime();

  return (
    <Panel className="px-(--card-spacing)" data-testid="activity-feed">
      <h2 className="text-base font-semibold">{T.accueil.activiteTitre}</h2>
      {items.length === 0 ? (
        <div className="flex items-center gap-4">
          <CardStackVisual className="w-14" />
          <Caption className="text-kl-text-2">{T.accueil.activiteVide}</Caption>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((a, i) => (
            <li key={`${a.user_id}-${a.card_id}`} className="kl-rise" style={{ "--i": i } as React.CSSProperties}>
              <Link href={a.is_me ? "/kollex/collection" : `/kollex/joueurs/${a.user_id}`} className="flex items-center gap-3 rounded-kl-control">
                <div className="w-11 shrink-0">
                  <GameCard card={a} rarity={byId.get(a.rarity_id)} />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="truncate text-[15px] text-kl-text">
                    <span className="font-semibold">{a.is_me ? T.accueil.activiteToi : a.display_name}</span>{" "}
                    <span className="text-kl-text-2">{(a.is_me ? T.accueil.activiteVerbeToi : T.accueil.activiteVerbe)[a.reason] ?? ""}</span>
                  </p>
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 truncate text-[13px] text-kl-muted">{a.name}</span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <RarityChip rarity={byId.get(a.rarity_id)} className="px-2 py-0.5 text-[12px]" />
                  <span className="text-[12px] text-kl-muted tabular">{T.accueil.ilYa(now - new Date(a.at).getTime())}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
