// Règles communes à plusieurs briques, sans dépendance à Next ni à Supabase (testables
// seules, comme les autres fichiers *-regles.ts). Avant ce fichier, chaque brique en avait
// sa propre copie, identique : les fichiers des briques les ré-exportent pour garder
// leurs noms habituels.

/** Fuseau de référence de tous les CSE (dates affichées et saisies). */
export const FUSEAU = "Europe/Paris";

/** Identifiant (uuid) bien formé. */
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const estUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Longueur maximale d'un lien saisi (même règle que la base). */
export const LIEN_MAX = 500;
/** Même règle que la base : https, un nom d'hôte avec un point, aucun espace. */
const LIEN_RE = /^https:\/\/[^\s/?#]+\.[^\s]*$/;

/** Lien sûr à mettre dans un href (https seulement) ; null sinon. */
export function lienSur(url: string | null | undefined): string | null {
  return url && url.length <= LIEN_MAX && LIEN_RE.test(url) ? url : null;
}

/** Type réel d'une image d'après ses premiers octets (on ne croit pas le nom ni le type annoncé). */
export function typeImage(octets: Uint8Array): "jpg" | "png" | "webp" | null {
  const b = octets;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return "png";
  if (
    b.length >= 12 &&
    String.fromCharCode(b[0], b[1], b[2], b[3]) === "RIFF" &&
    String.fromCharCode(b[8], b[9], b[10], b[11]) === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export const TYPE_MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;
