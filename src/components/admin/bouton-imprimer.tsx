"use client";

/** Bouton « Imprimer » de l'affiche (impression du navigateur ; styles @media print). */
import { buttonVariants } from "@/components/ui/button";
export function BoutonImprimer() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={buttonVariants()}
    >
      Imprimer
    </button>
  );
}
