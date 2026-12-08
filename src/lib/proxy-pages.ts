// Pages renvoyées directement par le proxy, avant tout rendu React : seul moyen
// d'avoir le bon statut HTTP (404, 503) avec cacheComponents. Les en-têtes de
// sécurité de next.config.ts s'y appliquent aussi.
// HTML minimal, sans script ni ressource externe (styles en ligne, permis par la CSP).

import { NextResponse } from "next/server";
import { PRODUIT } from "./produit";
import { THEME_COLORS } from "./theme-colors";

// Direction artistique (D1) : thème clair « menthe » des autres écrans, en valeurs écrites
// (src/lib/theme-colors.ts) : barre du haut avec la marque, puis le message dans une carte
// blanche. Polices système, marque en SVG dans la page (aucune ressource externe).
const C = THEME_COLORS;
const POLICE = "font-family:system-ui,-apple-system,'Segoe UI',sans-serif";
const BODY_STYLE = `margin:0;min-height:100vh;display:flex;flex-direction:column;${POLICE};background:${C.background};color:${C.text}`;
const HEADER_STYLE = `display:flex;align-items:center;gap:.625rem;min-height:4rem;padding:0 1.25rem;background:${C.surface};border-bottom:1px solid ${C.line}`;
const NOM_STYLE = "font-size:22px;line-height:1;font-weight:800;letter-spacing:-0.02em";
const MAIN_STYLE = "flex:1;display:flex;align-items:center;justify-content:center;padding:1.5rem";
const CARTE_STYLE =
  `max-width:28rem;width:100%;box-sizing:border-box;padding:2rem 1.5rem;text-align:center;background:${C.surface};` +
  `border:1px solid ${C.line};border-radius:20px`;
const TITRE_STYLE = "font-size:1.875rem;line-height:1.1;font-weight:800;letter-spacing:-0.02em;margin:0";
const MARQUE =
  `<svg aria-hidden="true" viewBox="0 0 32 32" width="32" height="32">` +
  `<rect x="2" y="9" width="17" height="17" rx="5" fill="${C.mint}"/>` +
  `<rect x="13" y="4" width="17" height="17" rx="5" fill="${C.mintStrong}" opacity=".8"/></svg>`;

function page(title: string, heading: string, text: string) {
  return (
    `<!doctype html><html lang="fr"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<meta name="theme-color" content="${C.background}">` +
    `<meta name="robots" content="noindex, nofollow"><title>${title}</title></head>` +
    `<body style="${BODY_STYLE}"><header style="${HEADER_STYLE}">${MARQUE}<span style="${NOM_STYLE}">${PRODUIT}</span></header>` +
    `<main style="${MAIN_STYLE}"><div style="${CARTE_STYLE}"><h1 style="${TITRE_STYLE}">${heading}</h1>` +
    `<p style="color:${C.muted};line-height:1.5;margin:.75rem 0 0">${text}</p></div></main></body></html>`
  );
}

const HTML = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" };

/**
 * CSE inconnu ou absent : même page, même statut dans les deux cas
 * (aucune liste de CSE, aucun indice sur leur existence).
 */
export function cseNotFoundResponse() {
  return new NextResponse(page("CSE introuvable", "CSE introuvable", "Vérifiez l’adresse transmise par votre CSE."), {
    status: 404,
    headers: HTML,
  });
}

/** Adresse interne (chemins /plateforme…) demandée directement : simple page introuvable. */
export function pageNotFoundResponse() {
  return new NextResponse(page("Page introuvable", "Page introuvable", "Vérifiez l’adresse."), { status: 404, headers: HTML });
}

/** Base injoignable : on n'affirme jamais à tort qu'un CSE n'existe pas. */
export function unavailableResponse() {
  return new NextResponse(page("Service indisponible", "Service momentanément indisponible", "Réessayez dans quelques instants."), {
    status: 503,
    headers: { ...HTML, "Retry-After": "30" },
  });
}
