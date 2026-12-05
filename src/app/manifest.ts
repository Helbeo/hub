import type { MetadataRoute } from "next";
import { PRODUIT } from "@/lib/produit";
import { THEME_COLORS } from "@/lib/theme-colors";

// Manifeste PWA minimal (icônes PNG à ajouter avec la direction artistique).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: PRODUIT,
    short_name: PRODUIT,
    description: `${PRODUIT} — plateforme des CSE.`,
    lang: "fr",
    start_url: "/",
    display: "standalone",
    background_color: THEME_COLORS.background,
    theme_color: THEME_COLORS.background,
    icons: [{ src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
