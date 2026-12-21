// Types et outils communs pour afficher les cartes.
// Rien n'est calculé ici : les données viennent de la base (cartes, raretés).

/** Une rareté telle que lue dans la table `rarities`. */
export type Rarity = { id: number; code: string; name: string; symbol: string; points: number; tradable?: boolean };

/** Ce qu'il faut pour dessiner une carte. */
export type CardFace = {
  number: string;
  name: string;
  image_path: string | null;
  rarity_id: number;
};

/** Bucket public des images du catalogue Kollex (copié de kollek-dev en K3). */
const CATALOG_BUCKET = "kollex-catalogue";

/** Adresse publique d'une image du bucket `kollex-catalogue`. */
export function cardImageUrl(imagePath: string | null | undefined): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!imagePath || !base) return null;
  const path = imagePath.split("/").map(encodeURIComponent).join("/");
  return `${base.replace(/\/$/, "")}/storage/v1/object/public/${CATALOG_BUCKET}/${path}`;
}
