"use client";

/** Bouton « Imprimer » de l'affiche (impression du navigateur ; styles @media print). */
export function BoutonImprimer() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex h-11 items-center justify-center rounded-lg bg-[var(--cse)] px-5 font-semibold text-[var(--cse-texte)] hover:opacity-90"
    >
      Imprimer
    </button>
  );
}
