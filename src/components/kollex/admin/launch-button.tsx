"use client";

// Lancement du jeu, avec confirmation explicite (définitif).
import { useState } from "react";
import { useRouter } from "next/navigation";
import { launchGameAction } from "@/app/(modules)/kollex/admin/actions";
import { Button } from "@/components/ui/button";
import { T } from "@/lib/kollex/textes";

export function LaunchButton({ disabled }: { disabled: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function launch() {
    setBusy(true);
    setError(null);
    const res = await launchGameAction();
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setConfirming(false);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      {!confirming ? (
        <Button size="lg" disabled={disabled} onClick={() => setConfirming(true)} data-testid="launch">
          {T.lancement.bouton}
        </Button>
      ) : (
        <div role="alertdialog" aria-labelledby="launch-confirm-title" className="flex flex-col gap-3 rounded-kl-panel border border-kl-line-strong bg-kl-surface-2 p-4" data-testid="launch-confirm">
          <p id="launch-confirm-title" className="font-semibold">{T.lancement.confirmerTitre}</p>
          <p className="text-sm text-kx-or-texte">{T.lancement.confirmerTexte}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="lg" disabled={busy} onClick={() => void launch()} data-testid="launch-confirm-yes">
              {T.lancement.confirmer}
            </Button>
            <Button size="lg" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
              {T.lancement.annuler}
            </Button>
          </div>
        </div>
      )}
      {error ? <p role="alert" className="text-sm text-kl-danger">{error}</p> : null}
    </div>
  );
}
