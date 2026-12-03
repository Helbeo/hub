import type { MetadataRoute } from "next";
import { COULEUR_FOND, PRODUIT } from "@/lib/produit";

// Manifeste PWA minimal (icônes PNG à ajouter avec la direction artistique).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: PRODUIT,
    short_name: PRODUIT,
    description: `${PRODUIT} — plateforme des CSE.`,
    lang: "fr",
    start_url: "/",
    display: "standalone",
    background_color: COULEUR_FOND,
    theme_color: COULEUR_FOND,
    icons: [{ src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
