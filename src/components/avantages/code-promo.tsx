"use client";

// Code promo d'un avantage (migration 26) : affiché en entier, copié en un clic.
import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CodePromo({ code }: { code: string }) {
  const [copie, setCopie] = useState(false);
  async function copier() {
    try {
      await navigator.clipboard.writeText(code);
      setCopie(true);
      setTimeout(() => setCopie(false), 2000);
    } catch {
      // Presse-papiers indisponible (navigateur ancien, page non sécurisée) : le code reste lisible.
    }
  }
  return (
    <div className="flex items-center gap-2 rounded-kl-control border border-dashed border-hub-line-strong bg-hub-surface-2 py-1.5 pr-1.5 pl-3">
      <span className="text-xs text-hub-muted">Code</span>
      <span className="min-w-0 flex-1 truncate font-mono text-sm font-semibold tracking-wide text-hub-text select-all" data-testid="code-promo">
        {code}
      </span>
      <button
        type="button"
        onClick={() => void copier()}
        className="flex shrink-0 items-center gap-1.5 rounded-kl-control bg-hub-surface px-2.5 py-1.5 text-xs font-medium text-hub-text-2 shadow-hub outline-none hover:text-hub-text focus-visible:outline-2 focus-visible:outline-kl-focus"
        aria-label={copie ? "Code copié" : `Copier le code ${code}`}
      >
        {copie ? <Check aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5" />}
        <span aria-live="polite">{copie ? "Copié" : "Copier"}</span>
      </button>
    </div>
  );
}
