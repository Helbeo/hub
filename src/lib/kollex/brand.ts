// Visuels de marque : le SEUL endroit qui choisit le dos des cartes et le dessin du paquet.
// Pour les remplacer (visuels d'Antoine, cosmétiques) : mettre le nouveau SVG dans docs/brand/,
// relancer `node scripts/brand-svg.mjs`, puis pointer ici vers le nouveau composant.
import { CardBackArt } from "@/components/kollex/brand/art/card-back-art";
import { PackArt } from "@/components/kollex/brand/art/pack-art";
import { PackGodArt } from "@/components/kollex/brand/art/pack-god-art";

export const BRAND = {
  /** Dos de carte (format des cartes d'Antoine, 1030 × 1527). */
  cardBack: CardBackArt,
  /** Paquet du jour et paquet bonus (600 × 1000). */
  pack: PackArt,
  /** God pack (même format, liseré plus fort, reflet holo or → violet). */
  packGod: PackGodArt,
  /** Ligne de déchirure du paquet, en fraction de sa hauteur (dessinée à y = 108 sur 1000). */
  packTearLine: 0.108,
  /** Proportions du paquet (largeur / hauteur). */
  packAspect: 600 / 1000,
} as const;
