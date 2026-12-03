// Pages renvoyées directement par le proxy, avant tout rendu React : seul moyen
// d'avoir le bon statut HTTP (404, 503) avec cacheComponents. Les en-têtes de
// sécurité de next.config.ts s'y appliquent aussi.
// HTML minimal, sans script ni ressource externe (styles en ligne, permis par la CSP).

import { NextResponse } from "next/server";

const PAGE_STYLE =
  "margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;" +
  "gap:.75rem;padding:1.5rem;text-align:center;font-family:system-ui,sans-serif;background:#fff;color:#0a0a0a";

function page(title: string, heading: string, text: string) {
  return (
    `<!doctype html><html lang="fr"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<meta name="robots" content="noindex, nofollow"><title>${title}</title></head>` +
    `<body style="${PAGE_STYLE}"><main><h1 style="font-size:1.875rem;margin:0">${heading}</h1>` +
    `<p style="color:#737373">${text}</p></main></body></html>`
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

/** Base injoignable : on n'affirme jamais à tort qu'un CSE n'existe pas. */
export function unavailableResponse() {
  return new NextResponse(page("Service indisponible", "Service momentanément indisponible", "Réessayez dans quelques instants."), {
    status: 503,
    headers: { ...HTML, "Retry-After": "30" },
  });
}
