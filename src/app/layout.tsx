import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import "./globals.css";
import { PRODUIT } from "@/lib/produit";
import { THEME_COLORS } from "@/lib/theme-colors";

// Polices de la direction artistique (reprise de Kollex, T6e), servies par notre site
// (téléchargées au build par next/font : aucun lien vers Google Fonts au chargement).
// Leurs variables sont lues par --kl-font-display et --kl-font-body (src/styles/design-tokens.css).
const display = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  weight: ["700", "800"],
  display: "swap",
});

const body = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: PRODUIT,
  description: `${PRODUIT} — plateforme des CSE.`,
  applicationName: PRODUIT,
  // Plateforme pas encore ouverte : pas de référencement (voir aussi robots.ts, X-Robots-Tag).
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  appleWebApp: { capable: true, title: PRODUIT, statusBarStyle: "default" },
  icons: { icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }] },
};

export const viewport: Viewport = {
  themeColor: THEME_COLORS.background,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${display.variable} ${body.variable} h-full antialiased`}>
      {/* Fond clair « menthe » (D1) partout, même avant le cadre d'un écran (chargement). */}
      <body data-hub data-theme="light" className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
