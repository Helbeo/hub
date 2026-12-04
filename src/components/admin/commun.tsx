"use client";

// Éléments partagés de l'espace d'administration : bouton « Copier », lien à
// transmettre, styles des boutons et des fenêtres de confirmation.
import { useState } from "react";
import { Check, Copy } from "lucide-react";

export const classePetitBouton =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-border px-3 text-sm font-medium hover:bg-accent";
export const classeFond = "fixed inset-0 bg-black/60";
export const classeFenetre =
  "fixed top-1/2 left-1/2 flex w-96 max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl border border-border bg-background p-5 shadow-xl";
export const classeBoutonDanger =
  "inline-flex h-11 w-full items-center justify-center rounded-lg bg-destructive px-4 font-semibold text-white hover:opacity-90 disabled:opacity-60";

export function Copier({ texte, libelle = "Copier" }: { texte: string; libelle?: string }) {
  const [copie, setCopie] = useState(false);
  async function copier() {
    try {
      await navigator.clipboard.writeText(texte);
      setCopie(true);
      window.setTimeout(() => setCopie(false), 2000);
    } catch {
      // Presse-papiers indisponible : le lien reste sélectionnable à l'écran.
    }
  }
  return (
    <button type="button" onClick={() => void copier()} className={classePetitBouton}>
      {copie ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {copie ? "Copié" : libelle}
    </button>
  );
}

export function Lien({ lien }: { lien: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 break-all rounded-md bg-muted px-2 py-1.5 text-xs" data-testid="lien">{lien}</code>
      <Copier texte={lien} />
    </div>
  );
}
