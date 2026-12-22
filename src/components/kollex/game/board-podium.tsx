// Classement : podium des 3 premiers, avec la plus belle carte de chacun (DESIGN.md §11.1).
import Link from "next/link";
import { Avatar } from "@/components/kollex/game/avatar";
import { GameCard } from "@/components/kollex/game/game-card";
import type { CardFace, Rarity } from "@/lib/kollex/cards";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

export type PodiumEntry = { user_id: string; display_name: string; score: number; rank: number; best: CardFace | null };

// Ordre d'affichage : 2e, 1er, 3e.
const LAYOUT = [
  { idx: 1, step: "h-14", card: "w-[62%]" },
  { idx: 0, step: "h-20", card: "w-[74%]" },
  { idx: 2, step: "h-10", card: "w-[62%]" },
];

export function BoardPodium({ entries, rarities, meId }: { entries: PodiumEntry[]; rarities: Rarity[]; meId: string | null }) {
  if (entries.length < 3) return null;
  const byId = new Map(rarities.map((r) => [r.id, r]));
  return (
    <ol className="grid grid-cols-3 items-end gap-3" aria-label={T.classement.podium} data-testid="board-podium">
      {LAYOUT.map(({ idx, step, card }, i) => {
        const e = entries[idx];
        const me = e.user_id === meId;
        return (
          <li key={e.user_id} className="kl-rise" style={{ "--i": i } as React.CSSProperties}>
            <Link href={`/kollex/joueurs/${e.user_id}`} className="kl-lift flex flex-col items-center gap-2 rounded-kl-panel">
              {e.best ? (
                <div className={cn("mb-1", card, idx === 0 ? "" : idx === 1 ? "-rotate-3" : "rotate-3")}>
                  <GameCard card={e.best} rarity={byId.get(e.best.rarity_id)} />
                </div>
              ) : null}
              <Avatar name={e.display_name} seed={e.user_id} size={idx === 0 ? "lg" : "md"} className={cn(idx === 0 && "ring-2 ring-kx-or ring-offset-2 ring-offset-kl-bg")} />
              <span className={cn("w-full truncate text-center text-sm font-semibold", me ? "text-kx-or-texte" : "text-kl-text")}>{e.display_name}</span>
              <span className="text-[13px] text-kl-muted tabular">{T.classement.points(e.score)}</span>
              <div className={cn("kl-panel-edge grid w-full place-items-center rounded-t-kl-panel bg-kl-surface", step)}>
                <span className={cn("font-display text-3xl font-extrabold tabular", idx === 0 ? "text-kx-or-texte" : "text-kl-text-2")}>{e.rank}</span>
              </div>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
