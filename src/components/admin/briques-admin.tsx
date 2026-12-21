"use client";

// Liste des briques ouvertes au CSE (migration 43) : un bouton « Masquer » ou « Afficher » chacune.
import { useActionState } from "react";
import { changerBrique, type ResultatBrique } from "@/app/admin/briques/actions";
import { classePetitBouton } from "@/components/admin/commun";
import type { Brique } from "@/lib/modules-regles";

export function BriquesAdmin({ briques }: { briques: Brique[] }) {
  if (briques.length === 0) {
    return <p className="rounded-kl-panel bg-kl-surface p-5 text-sm text-kl-text-2">Aucune brique n&apos;est ouverte à votre espace pour le moment.</p>;
  }
  return (
    <ul className="flex flex-col divide-y divide-kl-line rounded-kl-panel bg-kl-surface px-4 sm:px-5">
      {briques.map((b) => (
        <LigneBrique key={b.code} brique={b} />
      ))}
    </ul>
  );
}

function LigneBrique({ brique: b }: { brique: Brique }) {
  const [resultat, action, enCours] = useActionState<ResultatBrique, FormData>(changerBrique, null);
  return (
    <li className="flex flex-col gap-2 py-4" data-testid="brique" data-code={b.code}>
      <form action={action} className="flex items-center justify-between gap-4">
        <input type="hidden" name="module" value={b.code} />
        <input type="hidden" name="visible" value={b.visible ? "non" : "oui"} />
        <div className="flex min-w-0 flex-col">
          <span className="font-semibold text-kl-text">{b.nom}</span>
          <span role="status" className="text-sm text-kl-text-2" data-testid="etat-brique">{b.visible ? "Affichée" : "Masquée"}</span>
        </div>
        <button type="submit" disabled={enCours} aria-label={`${b.visible ? "Masquer" : "Afficher"} ${b.nom}`} className={classePetitBouton}>
          {b.visible ? "Masquer" : "Afficher"}
        </button>
      </form>
      {resultat && !resultat.ok ? <p role="alert" className="text-sm text-kl-danger">{resultat.erreur}</p> : null}
    </li>
  );
}
