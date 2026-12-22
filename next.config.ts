import type { NextConfig } from "next";

// Kollex (K4a) : images des cartes, bucket public « kollex-catalogue » du projet Supabase
// configuré (repris de Kollex). Next.js en produit des tailles réduites et les met en cache.
function catalogImagePatterns(): URL[] {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return [];
  try {
    return [new URL(`${base.replace(/\/$/, "")}/storage/v1/object/public/kollex-catalogue/**`)];
  } catch {
    return [];
  }
}

// -----------------------------------------------------------------------------
// En-têtes de sécurité HTTP (repris de Kollex).
// CSP : seules l'application elle-même et Supabase (API, temps réel, fichiers)
// sont autorisées ; la barre d'outils Vercel en préversion seulement.
// 'unsafe-inline' reste nécessaire aux scripts de démarrage de Next.js (pas de nonce
// avec le pré-rendu partiel) ; 'unsafe-eval' en développement local uniquement.
// -----------------------------------------------------------------------------
function securityHeaders() {
  const supabase = (() => {
    try {
      const u = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
      return { http: u.origin, ws: `${u.protocol === "https:" ? "wss:" : "ws:"}//${u.host}` };
    } catch {
      return null;
    }
  })();
  const dev = process.env.NODE_ENV === "development";
  const vercelPreview = process.env.VERCEL_ENV === "preview";
  const live = vercelPreview ? ["https://vercel.live"] : [];
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} ${live.join(" ")}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${supabase?.http ?? ""} ${vercelPreview ? "https://vercel.live https://vercel.com" : ""}`.trim(),
    "font-src 'self' data:",
    `connect-src 'self' ${supabase ? `${supabase.http} ${supabase.ws}` : ""} ${vercelPreview ? "https://vercel.live wss://ws-us3.pusher.com" : ""}`.trim(),
    `frame-src ${live.length ? live.join(" ") : "'none'"}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
  ].join("; ");
  return [
    { key: "Content-Security-Policy", value: csp },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    // Plateforme pas encore ouverte : jamais référencée par les moteurs de recherche.
    { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(self), gyroscope=(self)" },
  ];
}

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders() }];
  },
  // Image d'un événement (migration 20) : 3 Mo au plus après réduction dans le navigateur,
  // envoyée par une Server Action (1 Mo par défaut) ; reste sous la limite de Vercel (4,5 Mo).
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: catalogImagePatterns(),
    qualities: [75],
    // WebP seulement : l'AVIF est bien plus lent à produire à la première demande. Une image
    // réduite est gardée 7 jours (une carte remplacée à la même adresse met ce délai à changer).
    formats: ["image/webp"],
    minimumCacheTTL: 7 * 24 * 3600,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
