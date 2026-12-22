"use client";

// Jetons : barre « 4 / 7 jetons » et échange contre un paquet bonus (actif à 7).
// Le solde vient de la base ; l'échange est fait par redeem_tokens.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { redeemAction } from "@/app/(modules)/kollex/actions";
import { signalerModification } from "@/components/kollex/ecran-frais";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/kollex/ui/card";
import { ProgressBar } from "@/components/kollex/ui/progress-bar";
import { T } from "@/lib/kollex/textes";

export function TokenPanel({ balance, perPack }: { balance: number; perPack: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = balance >= perPack;
  const shown = Math.min(balance, perPack);

  async function redeem() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    const res = await redeemAction();
    if (!res.ok) {
      setError(res.error);
      setBusy(false);
      return;
    }
    signalerModification();
    router.push(`/kollex/paquet/ouvrir?bonus=${res.grantId}`);
  }

  return (
    <Panel className="px-(--card-spacing)" data-testid="tokens">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">{T.accueil.jetonsTitre}</h2>
        <span className="text-kl-text-2 tabular" data-testid="token-balance">{T.accueil.jetonsBarre(balance, perPack)}</span>
      </div>
      <ProgressBar value={shown} max={perPack} label={T.accueil.jetonsTitre} />
      <Button
        type="button"
        variant="outline"
        disabled={!ready || busy}
        onClick={() => void redeem()}
        data-testid="redeem"
        className="w-full"
      >
        {busy ? T.accueil.echangeEnCours : ready ? T.accueil.echanger(perPack) : T.accueil.jetonsManquants(perPack - balance)}
      </Button>
      {error ? <p role="alert" className="text-sm font-medium text-kl-danger">{error}</p> : null}
    </Panel>
  );
}
