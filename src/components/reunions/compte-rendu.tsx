import { FileText } from "lucide-react";
import type { CompteRenduAffiche } from "@/lib/reunions";
import { dateLongue } from "@/lib/elections-regles";
import { TYPES_REUNION } from "@/lib/reunions-regles";
import { cn } from "@/lib/utils";

/**
 * Icône de la rubrique « Comptes rendus » (migration 33) : même gabarit que « Vos élus »,
 * à la couleur ardoise de l'espace « Votre CSE » (tokens --mod-cse*).
 */
export function IconeComptesRendus({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-2xl bg-linear-135 from-mod-cse to-mod-cse-2 text-mod-cse-on shadow-sm",
        className,
      )}
    >
      <FileText className="size-5" />
    </span>
  );
}

/**
 * Carte d'un compte rendu : titre, date, type, résumé (replié s'il est long) et lien vers le
 * PDF (URL signée du bucket privé, valable une heure, nouvel onglet sans opener).
 */
export function CarteCompteRendu({ compteRendu: c }: { compteRendu: CompteRenduAffiche }) {
  const idTitre = `cr-${c.id}`;
  const long = (c.summary?.length ?? 0) > 280;
  return (
    <article aria-labelledby={idTitre} className="flex flex-col gap-3 rounded-hub-card border border-hub-line bg-hub-surface p-5 shadow-hub" data-testid="compte-rendu">
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2 text-sm text-hub-text-2">
          <time dateTime={c.meeting_date}>{dateLongue(c.meeting_date)}</time>
          <span className="rounded-kl-pill bg-mod-cse-soft px-2.5 py-0.5 text-xs font-semibold text-mod-cse-text" data-testid="type-compte-rendu">
            {TYPES_REUNION[c.kind]}
          </span>
        </div>
        <h3 id={idTitre} className="font-display text-lg leading-snug font-bold text-hub-text">{c.title}</h3>
      </div>
      {c.summary ? (
        long ? (
          <details className="group text-base text-hub-text-2">
            <summary className="cursor-pointer list-none">
              <span className="line-clamp-3 whitespace-pre-line group-open:line-clamp-none">{c.summary}</span>
              <span className="mt-1 inline-block text-sm font-medium text-hub-text underline underline-offset-4 group-open:hidden">Lire la suite</span>
            </summary>
          </details>
        ) : (
          <p className="text-base whitespace-pre-line text-hub-text-2">{c.summary}</p>
        )
      ) : null}
      {c.pdfUrl ? (
        <a
          href={c.pdfUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 self-start rounded-kl-pill border border-hub-line px-4 py-2 text-sm font-medium text-hub-text outline-none hover:border-hub-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus"
          data-testid="pdf-compte-rendu"
        >
          <FileText aria-hidden className="size-4" />
          Ouvrir le PDF
        </a>
      ) : null}
    </article>
  );
}
