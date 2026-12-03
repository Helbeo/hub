import type { MetadataRoute } from "next";

// Plateforme pas encore ouverte : tout est interdit aux moteurs de recherche.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
