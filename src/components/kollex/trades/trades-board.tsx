"use client";

// Page « Échanges » : offres reçues (accepter / refuser), envoyées (annuler), historique.
// Chaque action passe par la base, qui revérifie tout et renvoie un message clair.
import { useMemo, useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/kollex/ui/empty-state";
import { useRouter } from "next/navigation";
import { cancelTradeAction, respondTradeAction } from "@/app/(modules)/kollex/actions";
import { Countdown } from "@/components/kollex/game/countdown";
import { TradePair } from "@/components/kollex/trades/trade-pair";
import { Button, buttonVariants } from "@/components/ui/button";
import { StatusChip } from "@/components/kollex/ui/status-chip";
import type { Rarity } from "@/lib/kollex/cards";
import { formatDateTimeParis } from "@/lib/kollex/paris-time";
import type { Trade, Trades } from "@/lib/kollex/trades";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

type Tab = "recues" | "envoyees" | "historique";
type Pending = { tradeId: string; kind: "accept" | "cancel" } | null;

export function TradesBoard({ trades, rarities, serverNow, flash }: { trades: Trades; rarities: Rarity[]; serverNow: string; flash?: string }) {
  const router = useRouter();
  const byId = useMemo(() => new Map(rarities.map((r) => [r.id, r])), [rarities]);
  const [tab, setTab] = useState<Tab>(trades.received.length > 0 || trades.sent.length === 0 ? "recues" : "envoyees");
  const [confirm, setConfirm] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(flash ?? null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>, success: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    const res = await action();
    setBusy(false);
    setConfirm(null);
    if (!res.ok) return setError(res.error);
    setMessage(success);
    router.refresh();
  }

  const lists: Record<Tab, Trade[]> = { recues: trades.received, envoyees: trades.sent, historique: trades.history };
  const empty: Record<Tab, string> = { recues: T.echanges.aucuneRecue, envoyees: T.echanges.aucuneEnvoyee, historique: T.echanges.aucunHistorique };
  const counts: Record<Tab, number | null> = { recues: trades.received.length, envoyees: trades.sent.length, historique: null };

  function title(t: Trade) {
    const name = t.other?.display_name ?? T.echanges.compteSupprime;
    if (t.status !== "pending") return T.echanges.avec(name);
    return t.direction === "received" ? T.echanges.deLaPart(name) : T.echanges.pour(name);
  }

  return (
    <div className="flex flex-col gap-4">
      {!trades.trades_enabled ? <p className="rounded-kl-panel bg-kl-surface p-4 text-sm text-kl-text-2">{T.echanges.desactives}</p> : null}
      {trades.next_offer_at ? (
        <p className="text-sm text-kl-muted tabular" data-testid="next-offer">
          <Countdown target={trades.next_offer_at} serverNow={serverNow} text="prochaineOffre" />
        </p>
      ) : null}

      <div className="grid grid-cols-3 gap-1 rounded-kl-control bg-kl-surface p-1" role="tablist">
        {(Object.keys(lists) as Tab[]).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn("flex h-11 items-center justify-center gap-1.5 rounded-[9px] text-sm font-semibold transition-colors", tab === k ? "bg-kl-surface-2 text-kl-text" : "text-kl-muted hover:text-kl-text")}
            data-testid={`tab-${k}`}
          >
            {T.echanges.onglets[k]}
            {counts[k] ? <span className="min-w-5 rounded-kl-pill bg-kx-or px-1.5 text-[12px] leading-5 font-semibold text-kx-sur-or tabular">{counts[k]}</span> : null}
          </button>
        ))}
      </div>

      {message ? <p role="status" className="rounded-kl-panel bg-kl-surface px-4 py-3 text-sm text-kl-text" data-testid="trade-message">{message}</p> : null}
      {error ? <p role="alert" className="rounded-kl-panel bg-kl-surface px-4 py-3 text-sm font-medium text-kl-danger" data-testid="trade-error">{error}</p> : null}

      {lists[tab].length === 0 ? (
        <EmptyState text={empty[tab]}>
          {tab !== "historique" && trades.trades_enabled ? (
            <>
              <p className="text-[13px] text-kl-muted">{T.echanges.commentFaire}</p>
              <Link href="/kollex/joueurs" className={buttonVariants({ variant: "outline" })}>{T.echanges.voirJoueurs}</Link>
            </>
          ) : null}
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-3" data-testid={`list-${tab}`}>
          {lists[tab].map((t) => (
            <li key={t.id} className="flex flex-col gap-3 rounded-kl-panel bg-kl-surface p-4" data-testid="trade" data-status={t.status}>
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-semibold">{title(t)}</p>
                {t.status === "pending" ? (
                  <span className="shrink-0 text-[13px] font-medium text-kl-muted tabular">
                    <Countdown target={t.expires_at} serverNow={serverNow} text="expireDans" />
                  </span>
                ) : (
                  <StatusChip className="shrink-0" data-testid="trade-status">{T.echanges.statut[t.status]}</StatusChip>
                )}
              </div>
              <TradePair give={t.give} get={t.get} rarities={byId} />
              {t.status !== "pending" ? (
                <p className="text-[13px] text-kl-muted">{T.echanges.le(formatDateTimeParis(t.resolved_at ?? t.expires_at))}</p>
              ) : confirm?.tradeId === t.id ? (
                <div role="alertdialog" aria-label={T.echanges.titre} className="flex flex-col gap-3 rounded-kl-control border border-kl-line-strong bg-kl-surface-2 p-3">
                  <p className="text-sm text-kl-text">{confirm.kind === "accept" ? T.echanges.confirmerAccepter : T.echanges.confirmerAnnuler}</p>
                  <div className="flex gap-2">
                    <Button
                      className="flex-1"
                      disabled={busy}
                      data-testid="confirm-yes"
                      onClick={() =>
                        void (confirm.kind === "accept"
                          ? run(() => respondTradeAction(t.id, true), T.echanges.accepte)
                          : run(() => cancelTradeAction(t.id), T.echanges.annulee))
                      }
                    >
                      {T.echanges.oui}
                    </Button>
                    <Button variant="outline" className="flex-1" disabled={busy} onClick={() => setConfirm(null)}>{T.echanges.non}</Button>
                  </div>
                </div>
              ) : t.direction === "received" ? (
                <div className="flex gap-2">
                  <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => setConfirm({ tradeId: t.id, kind: "accept" })} data-testid="trade-accept">
                    {T.echanges.accepter}
                  </Button>
                  <Button variant="outline" className="flex-1" disabled={busy} onClick={() => void run(() => respondTradeAction(t.id, false), T.echanges.refuse)} data-testid="trade-refuse">
                    {T.echanges.refuser}
                  </Button>
                </div>
              ) : (
                <Button variant="outline" disabled={busy} onClick={() => setConfirm({ tradeId: t.id, kind: "cancel" })} data-testid="trade-cancel">
                  {T.echanges.annuler}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
