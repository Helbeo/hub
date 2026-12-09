import { ArrowUpRight, CalendarClock, Gift } from "lucide-react";
import { CodePromo } from "@/components/avantages/code-promo";
import { libelleCategorie, lienSur, phraseFin, siteDuLien, type Avantage } from "@/lib/avantages-regles";
import { cn } from "@/lib/utils";

/**
 * Icône de la brique « Mes avantages » (migration 26) : même gabarit que les applications
 * (icône carrée arrondie en dégradé), à sa couleur turquoise (tokens --mod-avantages*).
 */
export function IconeAvantages({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-2xl bg-linear-135 from-mod-avantages to-mod-avantages-2 text-mod-avantages-on shadow-sm",
        className,
      )}
    >
      <Gift className="size-5" />
    </span>
  );
}

/**
 * Carte d'un avantage : catégorie, titre, description, code promo (copiable), date de fin et
 * lien vers l'offre (https seulement, nouvel onglet, sans opener ni referrer).
 * `resume` : description coupée à trois lignes (accueil).
 */
export function CarteAvantage({ avantage: a, resume = false }: { avantage: Avantage; resume?: boolean }) {
  const lien = lienSur(a.url);
  const site = siteDuLien(a.url);
  const fin = phraseFin(a.valid_until);
  const idTitre = `avantage-${a.id}`;
  return (
    <li aria-labelledby={idTitre} className="flex flex-col gap-3 rounded-hub-card border border-hub-line bg-hub-surface p-4 shadow-hub sm:p-5" data-testid="avantage">
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-kl-pill bg-mod-avantages-soft px-2.5 py-0.5 text-xs font-semibold text-mod-avantages-text" data-testid="categorie-avantage">
          {libelleCategorie(a.category)}
        </span>
        {fin ? (
          <span className="flex items-center gap-1 text-xs text-hub-muted">
            <CalendarClock aria-hidden className="size-3.5" />
            {fin}
          </span>
        ) : null}
      </div>
      <h3 id={idTitre} className="font-display text-lg leading-tight font-bold break-words text-hub-text" data-testid="titre-avantage">
        {a.title}
      </h3>
      {a.description ? (
        <p className={cn("text-sm leading-relaxed break-words whitespace-pre-line text-hub-text-2", resume && "line-clamp-3")}>{a.description}</p>
      ) : null}
      <div className="mt-auto flex flex-col gap-2 pt-1">
        {a.promo_code ? <CodePromo code={a.promo_code} /> : null}
        {lien ? (
          <a
            href={lien}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 rounded-kl-control border border-hub-line px-3 py-2 text-sm font-medium text-hub-text outline-none hover:border-mod-avantages hover:bg-mod-avantages-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus"
            data-testid="lien-avantage"
          >
            Voir l&apos;offre{site ? <span className="truncate font-normal text-hub-muted">· {site}</span> : null}
            <ArrowUpRight aria-hidden className="size-4 shrink-0" />
            <span className="sr-only">(nouvel onglet)</span>
          </a>
        ) : null}
      </div>
    </li>
  );
}
