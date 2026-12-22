"use client";

// Interrupteur « Échanges activés ». Désactiver demande une confirmation :
// les offres en attente seront annulées.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { setTradesEnabledAction } from "@/app/(modules)/kollex/admin/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

export function TradesToggle({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save(value: boolean) {
    setBusy(true);
    setError(null);
    setSaved(false);
    const res = await setTradesEnabledAction(value);
    setBusy(false);
    setConfirming(false);
    if (!res.ok) return setError(res.error);
    setSaved(true);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="trades-setting">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold">{T.reglages.echangesTitre}</h2>
        <span
          className={cn("rounded-kl-pill px-2.5 py-1 text-xs font-semibold", enabled ? "bg-kl-surface-2 text-kl-text" : "bg-kl-surface-2 text-kl-muted")}
          data-testid="trades-state"
        >
          {enabled ? T.reglages.active : T.reglages.desactive}
        </span>
      </div>
      <p className="text-sm text-kl-muted">{T.reglages.echangesAide}</p>

      {confirming ? (
        <div role="alertdialog" aria-labelledby="trades-confirm" className="flex flex-col gap-3 rounded-kl-control border border-kl-line-strong bg-kl-surface-2 p-3">
          <p id="trades-confirm" className="text-sm">{T.reglages.confirmerDesactiver}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" disabled={busy} onClick={() => void save(false)} data-testid="trades-confirm-yes">{T.reglages.confirmer}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>{T.reglages.annuler}</Button>
          </div>
        </div>
      ) : enabled ? (
        <Button variant="outline" disabled={busy} onClick={() => setConfirming(true)} data-testid="trades-disable">{T.reglages.desactiver}</Button>
      ) : (
        <Button disabled={busy} onClick={() => void save(true)} data-testid="trades-enable">{T.reglages.activer}</Button>
      )}

      {saved ? <p role="status" className="text-sm text-kl-text">{T.reglages.enregistre}</p> : null}
      {error ? <p role="alert" className="text-sm text-kl-danger">{error}</p> : null}
    </div>
  );
}
