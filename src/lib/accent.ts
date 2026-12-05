// Accent de l'écran = couleur du CSE (organizations.branding.couleur), T6e. Calculé côté
// serveur, injecté en style sur le conteneur de l'écran : les valeurs remplacent celles de
// src/styles/design-tokens.css (mêmes noms que Kollex : --kl-accent…). Sans dépendance :
// testé seul (tests/unit/accent.test.ts). Contraste selon WCAG 2.1 (AA : 4,5:1 pour un texte).
//
// Fichier autorisé à contenir des couleurs écrites (scripts/check-colors.mjs) : noir et
// blanc du calcul, accent neutre, et fonds des deux thèmes (égaux aux tokens, testé).

export type Theme = "sombre" | "clair";

/** Accent d'un CSE sans couleur : gris neutre, AA sur les deux thèmes (décision de Lucas). */
export const ACCENT_NEUTRE = "#5f6673";

/** Fonds sur lesquels l'accent peut servir de texte : --kl-bg, --kl-surface, --kl-surface-2. */
export const FONDS: Record<Theme, readonly string[]> = {
  sombre: ["#10131b", "#1a1e29", "#242938"],
  clair: ["#f6f4ef", "#ffffff", "#efece5"],
};

const NOIR = "#000000";
const BLANC = "#ffffff";
/** Seuil AA pour un texte de taille normale. */
export const AA = 4.5;

type Rgb = [number, number, number];

function rgb(hex: string): Rgb {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error("Couleur attendue au format #rrggbb.");
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

function hex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hexa: string): number {
  const [r, g, b] = rgb(hexa).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Rapport de contraste entre deux couleurs (1 à 21). */
export function contraste(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Mélange : t = 0 → a, t = 1 → b. */
export function melange(a: string, b: string, t: number): string {
  const [ca, cb] = [rgb(a), rgb(b)];
  return hex([0, 1, 2].map((i) => ca[i] + (cb[i] - ca[i]) * t) as Rgb);
}

/**
 * Les cinq variables d'accent d'un écran, pour une couleur déjà validée (#rrggbb) ou null.
 *  - --kl-accent       : la couleur du CSE (bouton principal, trait) ;
 *  - --kl-on-accent    : noir ou blanc, celui qui contraste le plus (au pire 4,58:1 : toujours AA) ;
 *  - --kl-accent-hover : la couleur poussée de 12 % à l'opposé de son texte (contraste accru) ;
 *  - --kl-accent-text  : la couleur éclaircie (sombre) ou assombrie (clair) juste assez pour
 *                        4,5:1 sur les trois fonds du thème (texte, lien) ;
 *  - --kl-focus        : idem (anneau de focus : 3:1 exigé, 4,5:1 obtenu).
 */
export function accentCse(couleur: string | null, theme: Theme): Record<string, string> {
  const accent = (couleur ?? ACCENT_NEUTRE).toLowerCase();
  rgb(accent);
  const surAccent = contraste(accent, NOIR) >= contraste(accent, BLANC) ? NOIR : BLANC;
  const survol = melange(accent, surAccent === BLANC ? NOIR : BLANC, 0.12);
  const cible = theme === "sombre" ? BLANC : NOIR;
  let texte = accent;
  for (let pas = 0; pas <= 100; pas++) {
    texte = melange(accent, cible, pas / 100);
    if (FONDS[theme].every((f) => contraste(texte, f) >= AA)) break;
  }
  return {
    "--kl-accent": accent,
    "--kl-on-accent": surAccent,
    "--kl-accent-hover": survol,
    "--kl-accent-text": texte,
    "--kl-focus": texte,
  };
}
