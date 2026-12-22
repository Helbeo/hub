// Visuels de marque : le SEUL endroit qui choisit le dos des cartes et le dessin du paquet.
// Images de Lucas (22/12/2026), communes à tous les clients, sans texte ; le nom de l'entreprise
// est posé dessus en direct (src/components/kollex/brand). Pour les remplacer : mettre les
// nouvelles images (fond transparent, sans texte) dans src/assets/kollex, aux mêmes proportions.
import boosterBleu from "@/assets/kollex/booster-bleu.webp";
import boosterDore from "@/assets/kollex/booster-dore.webp";
import dosBleu from "@/assets/kollex/dos-bleu.webp";
import dosDore from "@/assets/kollex/dos-dore.webp";

/** `logo` : centre du cercle sombre, échelle, et place laissée au nom (avant échelle). */
export const BRAND = {
  /** Paquet du jour et paquet bonus (bleu), god pack (doré) : 600 × 1000. */
  pack: {
    image: boosterBleu.src,
    imageGod: boosterDore.src,
    largeur: 600,
    hauteur: 1000,
    logo: { x: 303, y: 449, echelle: 0.94, cadre: { largeur: 396, hauteur: 124, tailleMax: 104 } },
    /** Lignes « BOOSTER » et « 5 CARTES ». */
    textes: { x: 303, booster: { y: 628, taille: 29, espace: 6 }, cartes: { y: 662, taille: 19, espace: 3 } },
  },
  /** Dos de carte (format des cartes d'Antoine, 1030 × 1527) ; doré pour les cartes d'un god pack. */
  cardBack: {
    image: dosBleu.src,
    imageGod: dosDore.src,
    largeur: 1030,
    hauteur: 1527,
    logo: { x: 528, y: 700, echelle: 1.6, cadre: { largeur: 396, hauteur: 150, tailleMax: 104 } },
  },
  /** Ligne de déchirure du paquet, en fraction de sa hauteur. */
  packTearLine: 0.108,
  /** Proportions du paquet (largeur / hauteur). */
  packAspect: 600 / 1000,
} as const;
