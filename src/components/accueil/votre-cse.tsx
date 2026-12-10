import Link from "next/link";
import { ArrowRight, FileText, Scale, UsersRound, type LucideIcon } from "lucide-react";
import type { CodeRubriqueOfficielle } from "@/lib/modules-regles";
import { cn } from "@/lib/utils";

/**
 * Charte des rubriques de l'espace officiel « Votre CSE » : même gabarit que les
 * applications (carte blanche, icône carrée en dégradé), une seule couleur sobre, l'ardoise
 * (tokens --mod-cse*), pour les distinguer des jeux. Toute rubrique officielle doit avoir sa
 * charte (tests/unit/modules.test.ts). Classes écrites en entier pour Tailwind.
 */
export const CHARTE_RUBRIQUES: Record<CodeRubriqueOfficielle, { nom: string; description: string; href: `/${string}`; Icone: LucideIcon }> = {
  elus: { nom: "Vos élus", description: "Trombinoscope, commissions et contact direct.", href: "/elus", Icone: UsersRound },
  reunions: { nom: "Comptes rendus", description: "Les PV et comptes rendus des réunions du CSE.", href: "/reunions", Icone: FileText },
  droits: { nom: "Vos droits", description: "Mutuelle, congés, accords : réponses et documents.", href: "/droits", Icone: Scale },
};

const classeCarte =
  "group flex items-center gap-4 rounded-hub-card border border-hub-line bg-hub-surface p-4 shadow-hub transition-[transform,box-shadow,border-color] duration-200 outline-none hover:-translate-y-0.5 hover:border-hub-line-strong hover:shadow-hub-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus sm:p-5";

/**
 * Section « Votre CSE » de l'accueil (migration 31) : l'espace officiel du CSE (élus, puis
 * comptes rendus et droits des salariés), à part des jeux et de « Mes avantages ».
 * Seulement si au moins une rubrique officielle est activée pour le CSE. Une rubrique peut
 * afficher une information du moment (« Élections le 10 mars 2027 », migration 32).
 */
export function VotreCse({
  rubriques,
  titre,
  notes = {},
}: {
  rubriques: CodeRubriqueOfficielle[];
  titre: string;
  /** Information du moment, à la place de la phrase de la rubrique (ex. date des prochaines élections). */
  notes?: Partial<Record<CodeRubriqueOfficielle, string>>;
}) {
  if (rubriques.length === 0) return null;
  return (
    <section aria-labelledby="titre-votre-cse" className="flex flex-col gap-4" data-testid="section-votre-cse">
      <h2 id="titre-votre-cse" className="font-display text-[22px] leading-[1.2] font-bold text-hub-text">{titre}</h2>
      <nav aria-label={titre} className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {rubriques.map((code) => {
          const { nom, description, href, Icone } = CHARTE_RUBRIQUES[code];
          const idDescription = `rubrique-${code}`;
          return (
            <Link key={code} href={href} aria-label={nom} aria-describedby={idDescription} className={classeCarte} data-testid="rubrique-cse">
              <span aria-hidden className={cn("flex size-12 shrink-0 items-center justify-center rounded-2xl shadow-sm", "bg-linear-135 from-mod-cse to-mod-cse-2 text-mod-cse-on")}>
                <Icone className="size-6" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-display text-lg leading-tight font-bold text-hub-text">{nom}</span>
                {notes[code] ? (
                  <span id={idDescription} className="text-sm leading-snug font-medium text-mod-cse-text" data-testid="note-rubrique">
                    {notes[code]}
                  </span>
                ) : (
                  <span id={idDescription} className="text-sm leading-snug text-hub-muted">{description}</span>
                )}
              </span>
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-full border border-hub-line text-hub-text-2 transition-colors group-hover:border-hub-mint group-hover:bg-hub-mint-soft group-hover:text-hub-mint-text"
              >
                <ArrowRight className="size-[18px]" />
              </span>
            </Link>
          );
        })}
      </nav>
    </section>
  );
}
