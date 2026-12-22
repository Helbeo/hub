"use client";

// Gagnants d'un lot : statut, « Marquer remis » (avec confirmation, possible sans
// réclamation préalable), et « Prolonger » quand la période est terminée avec du stock.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { extendGoldTicketAction, markGoldDeliveredAction } from "@/app/(modules)/kollex/admin/actions";
import { Button } from "@/components/ui/button";
import type { GoldWinner } from "@/lib/kollex/gold-admin";
import { formatDateParis } from "@/lib/kollex/paris-time";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

const BADGE: Record<GoldWinner["status"], string> = {
  won: "bg-kl-surface-2 text-kx-or-texte",
  claimed: "bg-kl-surface-2 text-kl-text",
  delivered: "bg-kl-surface-2 text-kl-text",
};

export function GoldWinners({ winners }: { winners: GoldWinner[] }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function deliver(winId: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    const res = await markGoldDeliveredAction(winId);
    setBusy(false);
    setConfirm(null);
    if (!res.ok) return setError(res.error);
    setMessage(T.ticketsOr.remisOk);
    router.refresh();
  }

  if (winners.length === 0) return <p className="text-sm text-kl-muted">{T.ticketsOr.aucunGagnant}</p>;
  return (
    <div className="flex flex-col gap-2">
      {message ? <p role="status" className="text-sm text-kl-text" data-testid="winner-message">{message}</p> : null}
      {error ? <p role="alert" className="text-sm text-kl-danger" data-testid="winner-error">{error}</p> : null}
      <ul className="flex flex-col gap-2" data-testid="gold-winners">
        {winners.map((w) => {
          const name = w.user_name ?? T.ticketsOr.compteSupprime;
          return (
            <li key={w.win_id} className="flex flex-col gap-2 rounded-kl-panel bg-kl-surface px-3 py-2" data-testid="gold-winner" data-status={w.status}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col">
                  <span className="text-sm font-medium">{name}</span>
                  <span className="text-xs text-kl-muted">
                    {T.ticketsOr.gagneLe(formatDateParis(w.won_at))}
                    {w.claimed_at && w.status === "claimed" ? ` · ${T.ticketsOr.reclameLe(formatDateParis(w.claimed_at))}` : ""}
                    {w.delivered_at ? ` · ${T.ticketsOr.remisLe(formatDateParis(w.delivered_at))}` : ""}
                  </span>
                </div>
                <span className={cn("shrink-0 rounded-kl-pill px-2 py-0.5 text-xs font-semibold", BADGE[w.status])}>{T.ticketsOr.statutGain[w.status]}</span>
              </div>
              {w.status !== "delivered" && w.user_id ? (
                confirm === w.win_id ? (
                  <div role="alertdialog" aria-label={T.ticketsOr.marquerRemis} className="flex flex-col gap-2 rounded-kl-control border border-kl-line-strong bg-kl-surface-2 p-2">
                    <p className="text-sm">{T.ticketsOr.confirmerRemis(name)}</p>
                    <div className="flex gap-2">
                      <Button className="flex-1" disabled={busy} onClick={() => void deliver(w.win_id)} data-testid="winner-confirm">{T.ticketsOr.confirmer}</Button>
                      <Button variant="ghost" className="flex-1" disabled={busy} onClick={() => setConfirm(null)}>{T.ticketsOr.non}</Button>
                    </div>
                  </div>
                ) : (
                  <Button variant="outline" className="self-start" onClick={() => setConfirm(w.win_id)} data-testid="winner-deliver">{T.ticketsOr.marquerRemis}</Button>
                )
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function GoldExtend({ ticketId, remaining, minDay }: { ticketId: string; remaining: number; minDay: string }) {
  const router = useRouter();
  const [day, setDay] = useState(minDay);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function extend() {
    setBusy(true);
    setError(null);
    const res = await extendGoldTicketAction(ticketId, day);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2 rounded-kl-panel border border-kl-line-strong bg-kl-surface-2 p-4" data-testid="gold-extend">
      <h2 className="font-display text-lg font-bold">{T.ticketsOr.prolongerTitre}</h2>
      <p className="text-sm text-kl-muted">{T.ticketsOr.prolongerAide(remaining)}</p>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-kl-muted">{T.ticketsOr.nouvelleFin}</span>
        <input type="date" min={minDay} value={day} onChange={(e) => setDay(e.target.value)} className="h-11 rounded-kl-control border border-kl-line bg-kl-surface text-kl-text placeholder:text-kl-muted px-3 text-base" name="gold-new-end" />
      </label>
      {error ? <p role="alert" className="text-sm text-kl-danger">{error}</p> : null}
      <Button variant="outline" disabled={busy || !day} onClick={() => void extend()} data-testid="gold-extend-submit">{T.ticketsOr.prolonger}</Button>
    </div>
  );
}
