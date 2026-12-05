"use client";

// Éléments partagés de l'espace d'administration : bouton « Copier », lien à
// transmettre, styles des boutons et des fenêtres de confirmation.
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Direction artistique (T6e) : boutons de Kollex (src/components/ui/button.tsx).
export const classePetitBouton = buttonVariants({ variant: "outline", size: "sm" });
/** Bouton destructif : texte et bordure --kl-danger, jamais un rouge plein, toujours avec confirmation. */
export const classePetitBoutonDanger = buttonVariants({ variant: "destructive", size: "sm" });
export const classeFond = "fixed inset-0 bg-kl-bg/80";
export const classeFenetre =
  "fixed top-1/2 left-1/2 flex w-96 max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-kl-panel border border-kl-line bg-kl-surface p-5 text-kl-text";
export const classeBoutonDanger = cn(buttonVariants({ variant: "destructive", size: "lg" }), "w-full");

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
      <code className="min-w-0 flex-1 break-all rounded-kl-control bg-kl-surface-2 px-2.5 py-2 text-[13px]" data-testid="lien">{lien}</code>
      <Copier texte={lien} />
    </div>
  );
}
