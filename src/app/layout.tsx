import type { Metadata, Viewport } from "next";
import "./globals.css";
import { COULEUR_FOND, PRODUIT } from "@/lib/produit";

export const metadata: Metadata = {
  title: PRODUIT,
  description: `${PRODUIT} — plateforme des CSE.`,
  applicationName: PRODUIT,
  // Plateforme pas encore ouverte : pas de référencement (voir aussi robots.ts, X-Robots-Tag).
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  appleWebApp: { capable: true, title: PRODUIT, statusBarStyle: "black-translucent" },
  icons: { icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }] },
};

export const viewport: Viewport = {
  themeColor: COULEUR_FOND,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
