import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { CHARTE_APPLICATIONS } from "@/components/accueil/charte-applications";
import type { Tuile } from "@/lib/modules-regles";
import { cn } from "@/lib/utils";

const classeCarte =
  "group relative flex items-center gap-4 rounded-hub-card border border-hub-line bg-hub-surface p-4 shadow-hub transition-[transform,box-shadow,border-color] duration-200 outline-none hover:-translate-y-0.5 hover:border-hub-line-strong hover:shadow-hub-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus sm:p-5";

/**
 * Carte d'une application (principe 1 : un clic). Toute la carte est le lien. Nom lisible
 * seul par les lecteurs d'écran (aria-label), phrase reliée par aria-describedby.
 * Application hébergée ailleurs (Kollex) : nouvel onglet, sans transmettre l'onglet ni
 * l'adresse d'origine (noopener noreferrer), flèche en diagonale.
 */
export function CarteApplication({ tuile, rang }: { tuile: Tuile; rang: number }) {
  const { description, Icone, classeIcone } = CHARTE_APPLICATIONS[tuile.code];
  const idDescription = `application-${tuile.code}`;
  const contenu = (
    <>
      <span aria-hidden className={cn("flex size-14 shrink-0 items-center justify-center rounded-2xl shadow-sm", classeIcone)}>
        <Icone className="size-7" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-display text-lg leading-tight font-bold text-hub-text" data-testid="nom-module">
          {tuile.nom}
        </span>
        <span id={idDescription} className="text-sm leading-snug text-hub-muted">
          {description}
        </span>
      </span>
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-full border border-hub-line text-hub-text-2 transition-colors group-hover:border-hub-mint group-hover:bg-hub-mint-soft group-hover:text-hub-mint-text"
      >
        {tuile.externe ? <ArrowUpRight className="size-[18px]" /> : <ArrowRight className="size-[18px]" />}
      </span>
    </>
  );
  const commun = {
    "data-testid": "tuile-module",
    "aria-describedby": idDescription,
    className: cn(classeCarte, "animate-in fade-in-0 slide-in-from-bottom-2 fill-mode-both duration-500"),
    style: { animationDelay: `${rang * 60}ms` },
  };
  return tuile.externe ? (
    <a href={tuile.href} target="_blank" rel="noopener noreferrer" aria-label={`${tuile.nom} (nouvel onglet)`} {...commun}>
      {contenu}
    </a>
  ) : (
    <Link href={tuile.href} aria-label={tuile.nom} {...commun}>
      {contenu}
    </Link>
  );
}
