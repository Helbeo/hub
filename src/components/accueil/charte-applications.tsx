import { GalleryHorizontalEnd, Lightbulb, Tag, Trophy, Vote, WholeWord, type LucideIcon } from "lucide-react";
import type { CodeApplication, CodeModuleExterne } from "@/lib/modules-regles";

/**
 * Charte des applications sur l'accueil du HUB : chaque brique a sa propre identité (couleur,
 * pictogramme, phrase), dans un gabarit commun (icône carrée arrondie en dégradé, carte
 * blanche). Couleurs : tokens --mod-* (src/styles/design-tokens.css), contrastes testés.
 * Toute application qui a une tuile doit avoir sa charte (tests/unit/modules.test.ts).
 * Les classes sont écrites en entier pour que Tailwind les trouve.
 */
export type Charte = { description: string; Icone: LucideIcon; classeIcone: string };

export const CHARTE_APPLICATIONS: Record<CodeApplication | CodeModuleExterne, Charte> = {
  kollex: {
    description: "Collectionnez et échangez les cartes de votre CSE.",
    Icone: GalleryHorizontalEnd,
    classeIcone: "bg-linear-135 from-mod-kollex to-mod-kollex-2 text-mod-kollex-on",
  },
  pronos: {
    description: "Pronostiquez les matchs et défiez vos collègues.",
    Icone: Trophy,
    classeIcone: "bg-linear-135 from-mod-pronos to-mod-pronos-2 text-mod-pronos-on",
  },
  jargo: {
    description: "Trouvez le mot du jour en six essais.",
    Icone: WholeWord,
    classeIcone: "bg-linear-135 from-mod-jargo to-mod-jargo-2 text-mod-jargo-on",
  },
  idees: {
    description: "Proposez vos idées et soutenez celles de vos collègues.",
    Icone: Lightbulb,
    classeIcone: "bg-linear-135 from-mod-idees to-mod-idees-2 text-mod-idees-on",
  },
  sondages: {
    description: "Donnez votre avis : sorties, cadeaux, thèmes…",
    Icone: Vote,
    classeIcone: "bg-linear-135 from-mod-sondages to-mod-sondages-2 text-mod-sondages-on",
  },
  annonces: {
    description: "Vendez et dénichez entre collègues.",
    Icone: Tag,
    classeIcone: "bg-linear-135 from-mod-annonces to-mod-annonces-2 text-mod-annonces-on",
  },
};
