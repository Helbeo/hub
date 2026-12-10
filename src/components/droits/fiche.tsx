import { ChevronDown, FileText, Scale } from "lucide-react";
import type { FicheAffichee } from "@/lib/droits";
import { cn } from "@/lib/utils";

/**
 * Icône de la rubrique « Vos droits » (migration 34) : même gabarit que les autres
 * rubriques de l'espace « Votre CSE », à la couleur ardoise (tokens --mod-cse*).
 */
export function IconeDroits({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-2xl bg-linear-135 from-mod-cse to-mod-cse-2 text-mod-cse-on shadow-sm",
        className,
      )}
    >
      <Scale className="size-5" />
    </span>
  );
}

/** Lien vers le PDF (URL signée du bucket privé, valable une heure, nouvel onglet sans opener). */
function LienPdf({ url, libelle }: { url: string; libelle: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2 self-start rounded-kl-pill border border-hub-line px-4 py-2 text-sm font-medium text-hub-text outline-none hover:border-hub-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus"
      data-testid="pdf-fiche"
    >
      <FileText aria-hidden className="size-4" />
      {libelle}
    </a>
  );
}

/**
 * Une fiche : question dépliable (réponse, puis document) ; un document sans réponse
 * s'affiche directement avec son lien. `ouverte` : dépliée d'office (recherche).
 */
export function Fiche({ fiche: f, ouverte = false }: { fiche: FicheAffichee; ouverte?: boolean }) {
  if (!f.body) {
    return (
      <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" data-testid="fiche">
        <span className="font-medium text-hub-text">{f.title}</span>
        {f.pdfUrl ? <LienPdf url={f.pdfUrl} libelle="Ouvrir le document" /> : null}
      </li>
    );
  }
  return (
    <li data-testid="fiche">
      <details className="group" open={ouverte}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 font-medium text-hub-text outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-kl-focus [&::-webkit-details-marker]:hidden">
          {f.title}
          <ChevronDown aria-hidden className="size-5 shrink-0 text-hub-muted transition-transform group-open:rotate-180" />
        </summary>
        <div className="flex flex-col gap-3 px-4 pb-4">
          <p className="text-base whitespace-pre-line text-hub-text-2" data-testid="reponse-fiche">{f.body}</p>
          {f.pdfUrl ? <LienPdf url={f.pdfUrl} libelle="Ouvrir le document" /> : null}
        </div>
      </details>
    </li>
  );
}
