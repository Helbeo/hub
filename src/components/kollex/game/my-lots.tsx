"use client";

// Mes lots : chaque gain du ticket d'or, avec « Réclamer » puis le statut.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { claimGoldTicketAction } from "@/app/(modules)/kollex/actions";
import { GoldTicketSlot } from "@/components/kollex/game/gold-ticket-slot";
import { Button } from "@/components/ui/button";
import { formatDateParis } from "@/lib/kollex/paris-time";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";
import { EmptyState } from "@/components/kollex/ui/empty-state";

export type MyLot = {
  id: string;
  status: "won" | "claimed" | "delivered";
  created_at: string;
  claimed_at: string | null;
  delivered_at: string | null;
  name: string;
  description: string | null;
  image_url: string | null;
};

const BADGE: Record<MyLot["status"], string> = {
  won: "bg-kx-or text-kx-sur-or",
  claimed: "bg-kl-surface-2 text-kl-text",
  delivered: "bg-kl-surface-2 text-kl-text-2",
};

export function MyLots({ lots }: { lots: MyLot[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function claim(id: string) {
    setBusy(id);
    setError(null);
    setMessage(null);
    const res = await claimGoldTicketAction(id);
    setBusy(null);
    if (!res.ok) return setError(res.error);
    setMessage(T.lots.reclameOk);
    router.refresh();
  }

  if (lots.length === 0) {
    return <EmptyState text={T.lots.aucun} data-testid="no-lots" />;
  }
  return (
    <div className="flex flex-col gap-3">
      {message ? <p role="status" className="rounded-kl-panel bg-kl-surface px-4 py-3 text-sm text-kl-text" data-testid="lot-message">{message}</p> : null}
      {error ? <p role="alert" className="text-sm font-medium text-kl-danger">{error}</p> : null}
      <ul className="flex flex-col gap-3">
        {lots.map((l) => (
          <li key={l.id} className="flex gap-4 rounded-kl-panel bg-kl-surface p-4" data-testid="my-lot" data-status={l.status}>
            <div className="w-24 shrink-0">
              <GoldTicketSlot ticket={l} />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex items-start justify-between gap-2">
                <p className="font-display text-lg leading-tight font-bold">{l.name}</p>
                <span className={cn("shrink-0 rounded-kl-pill px-2.5 py-1 text-[13px] leading-none font-semibold", BADGE[l.status])} data-testid="lot-status">{T.lots.statut[l.status]}</span>
              </div>
              {l.description ? <p className="text-sm text-kl-text-2">{l.description}</p> : null}
              <p className="text-[13px] text-kl-muted">
                {T.lots.gagneLe(formatDateParis(l.created_at))}
                {l.status === "claimed" && l.claimed_at ? ` · ${T.lots.reclameLe(formatDateParis(l.claimed_at))}` : ""}
                {l.status === "delivered" && l.delivered_at ? ` · ${T.lots.remisLe(formatDateParis(l.delivered_at))}` : ""}
              </p>
              {l.status === "won" ? (
                <Button className="mt-1" disabled={busy !== null} onClick={() => void claim(l.id)} data-testid="lot-claim">
                  {T.lots.reclamer}
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
