"use client";

// Offrir un paquet bonus à un joueur ou à tout le CSE, avec une date limite.
// Confirmation explicite avant l'envoi.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { grantPackAction } from "@/app/(modules)/kollex/admin/actions";
import { Button } from "@/components/ui/button";
import { formatDateParis } from "@/lib/kollex/paris-time";
import { T } from "@/lib/kollex/textes";

export type GiftPlayer = { id: string; display_name: string };

const ALL = "__all__";

export function GiftPackForm({ players, defaultExpiry, minDate }: { players: GiftPlayer[]; defaultExpiry: string; minDate: string }) {
  const router = useRouter();
  const [target, setTarget] = useState<string>(ALL);
  const [expiry, setExpiry] = useState(defaultExpiry);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dateLabel = expiry ? formatDateParis(`${expiry}T12:00:00Z`) : "";
  const player = players.find((p) => p.id === target);

  async function send() {
    setBusy(true);
    setError(null);
    setMessage(null);
    const res = await grantPackAction(target === ALL ? null : target, expiry);
    setBusy(false);
    setConfirming(false);
    if (!res.ok) return setError(res.error);
    setMessage(T.cadeaux.paquetOk(res.granted));
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="gift-pack">
      <h2 className="font-display text-lg font-bold">{T.cadeaux.paquetTitre}</h2>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-kl-muted">{T.cadeaux.destinataire}</span>
        <select
          value={target}
          onChange={(e) => { setTarget(e.target.value); setConfirming(false); }}
          className="h-11 rounded-kl-control border bg-kl-surface px-3 text-base"
          data-testid="gift-pack-target"
        >
          <option value={ALL}>{T.cadeaux.toutLeCse(players.length)}</option>
          {players.map((p) => (
            <option key={p.id} value={p.id}>{p.display_name}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-kl-muted">{T.cadeaux.expiration}</span>
        <input
          type="date"
          value={expiry}
          min={minDate}
          onChange={(e) => { setExpiry(e.target.value); setConfirming(false); }}
          className="h-11 rounded-kl-control border border-kl-line bg-kl-surface text-kl-text placeholder:text-kl-muted px-3 text-base"
          data-testid="gift-pack-expiry"
        />
      </label>

      {confirming ? (
        <div role="alertdialog" aria-labelledby="gift-pack-confirm" className="flex flex-col gap-3 rounded-kl-control border border-kl-line-strong bg-kl-surface-2 p-3">
          <p id="gift-pack-confirm" className="text-sm">
            {player ? T.cadeaux.confirmerPaquetUn(player.display_name, dateLabel) : T.cadeaux.confirmerPaquetTous(players.length, dateLabel)}
          </p>
          <div className="flex gap-2">
            <Button className="flex-1" disabled={busy} onClick={() => void send()} data-testid="gift-pack-confirm">{T.cadeaux.confirmer}</Button>
            <Button variant="ghost" className="flex-1" disabled={busy} onClick={() => setConfirming(false)}>{T.cadeaux.annuler}</Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" disabled={!expiry || players.length === 0} onClick={() => setConfirming(true)} data-testid="gift-pack-send">
          {T.cadeaux.offrirPaquet}
        </Button>
      )}
      {message ? <p role="status" className="text-sm text-kl-text" data-testid="gift-pack-message">{message}</p> : null}
      {error ? <p role="alert" className="text-sm text-kl-danger" data-testid="gift-pack-error">{error}</p> : null}
    </div>
  );
}
