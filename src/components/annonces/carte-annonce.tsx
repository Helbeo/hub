// Carte d'une petite annonce (migration 29) : photo de couverture, prix, titre, état,
// vendeur. Toute la carte ouvre la page de l'annonce.
import Link from "next/link";
import { ImageOff } from "lucide-react";
import { CATEGORIES, ETATS, formatPrix, type Annonce } from "@/lib/annonces-regles";
import { cn } from "@/lib/utils";

export function PastilleEtat({ etat, className }: { etat: Annonce["etat"]; className?: string }) {
  if (etat === "disponible") return null;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-kl-pill px-2.5 py-0.5 text-xs font-semibold",
        etat === "vendu" ? "bg-kl-text text-hub-surface" : "bg-mod-annonces-soft text-mod-annonces-text",
        className,
      )}
      data-testid="etat-annonce"
    >
      {ETATS[etat]}
    </span>
  );
}

export function CarteAnnonce({ annonce, photo, vendeur = true }: { annonce: Annonce; photo: string | null; vendeur?: boolean }) {
  return (
    <li className="list-none">
      <Link
        href={`/annonces/${annonce.id}`}
        className="group flex h-full flex-col overflow-hidden rounded-hub-card border border-hub-line bg-hub-surface shadow-hub outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus"
        data-testid="carte-annonce"
      >
        <span className={cn("relative flex aspect-[4/3] items-center justify-center bg-kl-surface-2", annonce.etat === "vendu" && "opacity-60")}>
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" loading="lazy" className="size-full object-cover transition-transform group-hover:scale-[1.02]" />
          ) : (
            <ImageOff aria-hidden className="size-8 text-kl-muted" />
          )}
          <PastilleEtat etat={annonce.etat} className="absolute top-2 left-2" />
        </span>
        <span className="flex flex-1 flex-col gap-1 p-3.5">
          <span className="font-display text-lg font-bold text-mod-annonces-text" data-testid="prix-annonce">{formatPrix(annonce.prixCentimes)}</span>
          <span className="line-clamp-2 font-medium text-kl-text" data-testid="titre-annonce">{annonce.titre}</span>
          <span className="mt-auto pt-1 text-xs text-kl-muted">
            {CATEGORIES[annonce.categorie]}
            {vendeur && annonce.vendeur ? ` · ${annonce.mienne ? "Vous" : annonce.vendeur}` : null}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** Grille des annonces (une colonne sur téléphone, jusqu'à quatre sur ordinateur). */
export function GrilleAnnonces({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4" data-testid={testId}>
      {children}
    </ul>
  );
}
