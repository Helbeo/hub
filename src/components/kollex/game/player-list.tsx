"use client";

// Annuaire : liste des joueurs du CSE avec recherche par nom.
import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import { Avatar } from "@/components/kollex/game/avatar";
import { StatusChip } from "@/components/kollex/ui/status-chip";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

export type PlayerRow = { user_id: string; display_name: string; score: number; rank: number; badges: number; is_me: boolean };

function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function PlayerList({ players }: { players: PlayerRow[] }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = normalize(query.trim());
    return q ? players.filter((p) => normalize(p.display_name).includes(q)) : players;
  }, [players, query]);

  return (
    <div className="flex flex-col gap-3">
      <label className="relative">
        <span className="sr-only">{T.joueurs.rechercher}</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-kl-muted" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={T.joueurs.rechercher}
          className="h-11 w-full rounded-kl-control border border-kl-line bg-kl-surface-2 pl-9 pr-3 text-base text-kl-text outline-none placeholder:text-kl-muted focus-visible:border-kl-focus"
        />
      </label>
      {shown.length === 0 ? (
        <p className="py-6 text-center text-kl-muted">{T.joueurs.aucun}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-kl-line overflow-hidden rounded-kl-panel bg-kl-surface" data-testid="players">
          {shown.map((p) => (
            <li key={p.user_id}>
              <Link href={`/kollex/joueurs/${p.user_id}`} className={cn("flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-kl-surface-2", p.is_me && "bg-kl-surface-2")} data-testid="player-row">
                <Avatar name={p.display_name} seed={p.user_id} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">
                    {p.display_name}
                    {p.is_me ? <StatusChip className="ml-2 py-0.5">{T.joueurs.moi}</StatusChip> : null}
                  </span>
                  <span className="text-[13px] font-medium text-kl-muted tabular">
                    {p.rank === 1 ? T.joueurs.premier : T.joueurs.rang(p.rank)} · {T.joueurs.points(p.score)} · {T.joueurs.badges(p.badges)}
                  </span>
                </div>
                <ChevronRight className="size-5 text-kl-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
