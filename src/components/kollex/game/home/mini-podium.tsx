// Accueil : podium du mois et ma place (DESIGN.md §11.1).
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Avatar } from "@/components/kollex/game/avatar";
import { Panel } from "@/components/kollex/ui/card";
import { Caption } from "@/components/kollex/ui/typography";
import type { LeaderboardRow } from "@/lib/kollex/game-data";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

// Ordre d'affichage : 2e, 1er, 3e (le 1er au centre, plus haut).
const PODIUM = [
  { place: 1, h: "h-14", tone: "text-kl-text-2" },
  { place: 0, h: "h-20", tone: "text-kx-or-texte" },
  { place: 2, h: "h-10", tone: "text-kl-text-2" },
];

export function MiniPodium({ rows, myId }: { rows: LeaderboardRow[]; myId: string }) {
  const top = rows.slice(0, 3);
  const me = rows.find((r) => r.user_id === myId);
  if (top.length === 0) return null;

  return (
    <Panel className="px-(--card-spacing)" data-testid="mini-podium">
      <Link href="/kollex/classement" className="flex items-center justify-between rounded-kl-control">
        <h2 className="text-base font-semibold">{T.accueil.podiumTitre}</h2>
        <span className="flex items-center gap-1 text-sm text-kl-muted">
          {T.accueil.voirClassement}
          <ChevronRight className="size-4" aria-hidden />
        </span>
      </Link>
      <ol className="grid grid-cols-3 items-end gap-2" aria-label={T.accueil.podiumTitre}>
        {PODIUM.map(({ place, h, tone }) => {
          const r = top[place];
          if (!r) return <li key={place} aria-hidden />;
          const isMe = r.user_id === myId;
          return (
            <li key={r.user_id} className="kl-rise flex min-w-0 flex-col items-center gap-1.5" style={{ "--i": place } as React.CSSProperties}>
              <Avatar name={r.display_name} seed={r.user_id} size={place === 0 ? "lg" : "md"} className={cn(place === 0 && "ring-2 ring-kx-or ring-offset-2 ring-offset-kl-surface")} />
              <span className={cn("w-full truncate text-center text-sm font-semibold", isMe ? "text-kx-or-texte" : "text-kl-text")}>
                {isMe ? T.classement.moi : r.display_name}
              </span>
              <span className="text-[13px] text-kl-muted tabular">{T.accueil.points(r.score)}</span>
              <div className={cn("grid w-full place-items-center rounded-t-kl-control bg-kl-surface-2", h)}>
                <span className={cn("font-display text-2xl font-bold tabular", tone)}>{r.rank}</span>
              </div>
            </li>
          );
        })}
      </ol>
      {me && me.rank > 3 ? (
        <Caption className="text-center text-kl-text-2" data-testid="my-rank">
          {T.accueil.maPlace(me.rank, rows.length, me.score)}
        </Caption>
      ) : null}
    </Panel>
  );
}
