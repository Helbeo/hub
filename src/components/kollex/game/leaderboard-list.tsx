"use client";

// Classement du CSE. Ma ligne reste visible : collée en bas de l'écran quand
// elle est hors de vue. Toucher une ligne ouvre la fiche du joueur.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Avatar } from "@/components/kollex/game/avatar";
import { StatusChip } from "@/components/kollex/ui/status-chip";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

export type BoardRow = { user_id: string; display_name: string; score: number; rank: number; distinct_cards: number };


function Row({ r, me, innerRef, month }: { r: BoardRow; me: boolean; innerRef?: React.Ref<HTMLAnchorElement>; month?: boolean }) {
  return (
    <Link
      ref={innerRef}
      href={`/kollex/joueurs/${r.user_id}`}
      className={cn("flex min-h-14 items-center gap-3 px-4 py-2 transition-colors hover:bg-kl-surface-2", me && "bg-kl-surface-2")}
      data-testid={me ? "my-row" : "board-row"}
    >
      <span className={cn("w-8 text-center font-display text-lg font-bold tabular", r.rank <= 3 ? "text-kx-or-texte" : "text-kl-muted")}>{r.rank}</span>
      <Avatar name={r.display_name} seed={r.user_id} size="sm" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold">
          {r.display_name}
          {me ? <StatusChip className="ml-2 py-0.5">{T.classement.moi}</StatusChip> : null}
        </span>
        <span className="text-[13px] text-kl-muted tabular">{month ? T.classement.nouvellesCartes(r.distinct_cards) : T.classement.cartes(r.distinct_cards)}</span>
      </span>
      <span className="font-semibold text-kl-text tabular">{T.classement.points(r.score)}</span>
    </Link>
  );
}

/** month : classement « Ce mois-ci » (le nombre de cartes est celui des nouvelles cartes du mois). */
export function LeaderboardList({ rows, meId, month = false }: { rows: BoardRow[]; meId: string | null; month?: boolean }) {
  const myRef = useRef<HTMLAnchorElement>(null);
  const [myVisible, setMyVisible] = useState(true);
  const mine = rows.find((r) => r.user_id === meId) ?? null;

  useEffect(() => {
    const el = myRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setMyVisible(e.isIntersecting), { rootMargin: "0px 0px -80px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  if (rows.length === 0) return <p className="py-6 text-center text-kl-muted">{T.classement.vide}</p>;

  return (
    <>
      <ol className="flex flex-col divide-y divide-kl-line overflow-hidden rounded-kl-panel bg-kl-surface" data-testid="leaderboard">
        {rows.map((r) => (
          <li key={r.user_id}>
            <Row r={r} me={r.user_id === meId} innerRef={r.user_id === meId ? myRef : undefined} month={month} />
          </li>
        ))}
      </ol>
      {mine && !myVisible ? (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 px-5 lg:bottom-6" data-testid="my-row-sticky">
          <div className="mx-auto max-w-md overflow-hidden rounded-kl-panel border border-kl-line-strong bg-kl-surface-2 lg:max-w-2xl">
            <Row r={mine} me month={month} />
          </div>
        </div>
      ) : null}
    </>
  );
}
