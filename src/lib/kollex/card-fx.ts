// Réglages de TOUS les effets visuels des cartes et des moments forts (docs/DESIGN.md §7).
// Seul endroit à modifier pour régler la brillance, les lueurs de révélation, le paquet
// scellé, le ticket d'or et la pop-up de badge. Clé = rarities.code ; une rareté inconnue
// n'a aucun effet. Les couleurs sont toujours des tokens (src/styles/design-tokens.css).
// Rien ici ne décide d'un tirage : ces réglages ne font que mettre en scène ce que la base a renvoyé.

/** Couleur d'un token, avec une opacité (0 à 1). */
export function tokenAlpha(token: string, alpha: number): string {
  return `color-mix(in srgb, var(${token}) ${Math.round(alpha * 100)}%, transparent)`;
}

// -----------------------------------------------------------------------------
// Brillance de la carte (au doigt, à la souris, à l'inclinaison du téléphone)
//   glare : intensité du reflet clair qui suit le doigt (0 à 1)
//   holo  : intensité du reflet holographique (0 à 1)
//   tilt  : inclinaison maximale de la carte, en degrés
//   glow  : lueur colorée autour de la carte (couleur CSS ou null)
// -----------------------------------------------------------------------------
export type ShineSettings = { glare: number; holo: number; tilt: number; glow: string | null };

export const NO_SHINE: ShineSettings = { glare: 0, holo: 0, tilt: 0, glow: null };

export const CARD_SHINE: Record<string, ShineSettings> = {
  common:    { glare: 0.1,  holo: 0,    tilt: 3,  glow: null }, // relief léger pour toutes (DESIGN.md §11.3)
  uncommon:  { glare: 0.18, holo: 0,    tilt: 4,  glow: null },
  rare:      { glare: 0.25, holo: 0.08, tilt: 6,  glow: null },
  epic:      { glare: 0.35, holo: 0.3,  tilt: 9,  glow: tokenAlpha("--kl-rarity-epic", 0.5) },
  legendary: { glare: 0.45, holo: 0.55, tilt: 12, glow: tokenAlpha("--kl-rarity-legendary", 0.6) },
};

export function shineFor(rarityCode: string | null | undefined): ShineSettings {
  return (rarityCode && CARD_SHINE[rarityCode]) || NO_SHINE;
}

/** Couleur du reflet qui suit le doigt (« papier » de la DA). */
export const GLARE_TOKEN = "--kl-text";

/** Reflet holographique : bandes aux couleurs des raretés. */
export const HOLO_GRADIENT =
  "linear-gradient(115deg, transparent 20%, var(--kl-rarity-legendary) 32%, var(--kl-rarity-uncommon) 42%, var(--kl-rarity-rare) 52%, var(--kl-rarity-epic) 62%, var(--kx-or-clair) 70%, transparent 80%)";

// -----------------------------------------------------------------------------
// Révélation d'une carte, intensité croissante avec la rareté (DESIGN.md §7)
//   Commune, Peu commune : simple retournement.
//   Rare : légère lueur bleue. Épique : lueur violette + reflet.
//   Légendaire : halo or, reflet holo, particules, vibration légère.
//   suspenseMs : attente avant le retournement (dernière carte du paquet seulement)
//   glow       : lueur derrière la carte une fois retournée (null = aucune)
//   sheen      : reflet qui balaie la carte au retournement
//   shake      : tremblement pendant l'attente, en px (0 = aucun)
//   particles  : nombre de petites particules or (0 = aucune)
//   vibrate    : motif de vibration du téléphone (Android ; ignoré ailleurs)
// -----------------------------------------------------------------------------
export type RevealSettings = {
  suspenseMs: number;
  glow: string | null;
  sheen: boolean;
  shake: number;
  particles: number;
  vibrate: number[] | null;
};

export const NO_REVEAL: RevealSettings = { suspenseMs: 0, glow: null, sheen: false, shake: 0, particles: 0, vibrate: null };

export const REVEAL: Record<string, RevealSettings> = {
  common:    NO_REVEAL,
  uncommon:  NO_REVEAL,
  rare:      { suspenseMs: 600,  glow: tokenAlpha("--kl-rarity-rare", 0.35),      sheen: false, shake: 0, particles: 0,  vibrate: null },
  epic:      { suspenseMs: 1200, glow: tokenAlpha("--kl-rarity-epic", 0.5),       sheen: true,  shake: 3, particles: 0,  vibrate: null },
  legendary: { suspenseMs: 2000, glow: tokenAlpha("--kl-rarity-legendary", 0.6),  sheen: true,  shake: 5, particles: 14, vibrate: [30, 60, 40] },
};

export function revealFor(rarityCode: string | null | undefined): RevealSettings {
  return (rarityCode && REVEAL[rarityCode]) || NO_REVEAL;
}

/** Durées des étapes d'ouverture (ms). Réduites à REDUCED_MAX_MS si « réduire les animations ». */
export const OPENING_MS = { minShake: 700, god: 1500, tearing: 750, cardIn: 350, flip: 550, sheen: 900 } as const;
export const REDUCED_MAX_MS = 120;

// -----------------------------------------------------------------------------
// Paquet scellé : liseré or 1,5 px, halo or diffus derrière (≈ 22 %).
// God pack : liseré et halo plus intenses, reflet holo.
// -----------------------------------------------------------------------------
/** Halo du paquet : ellipse qui s'éteint AVANT les bords de sa zone (jamais coupée net). */
export function packHalo(color: string): string {
  return `radial-gradient(ellipse closest-side, ${color}, transparent)`;
}

export const PACK_FX = {
  border: "1.5px",
  halo: tokenAlpha("--kx-or", 0.22),
  godBorder: "2.5px",
  godHalo: tokenAlpha("--kx-or", 0.5),
} as const;

// -----------------------------------------------------------------------------
// Ticket d'or (même famille que la Légendaire, distinct d'une carte)
// -----------------------------------------------------------------------------
export const GOLD_TICKET_FX = {
  glow: tokenAlpha("--kx-or", 0.35),
  sheen: tokenAlpha("--kx-or-clair", 0.35),
} as const;

// -----------------------------------------------------------------------------
// Pop-up de badge : une seule lueur or
// -----------------------------------------------------------------------------
export const BADGE_POPUP_FX = {
  glow: tokenAlpha("--kx-or", 0.3),
} as const;
