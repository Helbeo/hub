// RÉGLAGES DE L'OUVERTURE DU PAQUET (phase 3.7, docs/phases/demande-phase3-7.md).
// C'est le SEUL fichier à modifier pour ajuster durées, courbes, distances, volumes,
// nombres de particules et effets par rareté. Rien ici ne décide d'un tirage : ces réglages
// mettent seulement en scène ce que la base a déjà enregistré (open_pack).
//
// Unités : durées en millisecondes ; positions du geste en fraction du paquet (0 à 1) ;
// distances en pixels CSS ; angles en degrés. Couleurs : uniquement des tokens (--kl-…).

/** Courbe CSS cubic-bezier, sous la forme attendue par motion. */
export type Bezier = [number, number, number, number];

// -----------------------------------------------------------------------------
// 3.1 Paquet scellé
// -----------------------------------------------------------------------------
export const SEALED = {
  floatMs: 5000, // flottement : durée d'un aller-retour
  floatUpPx: 9, // hauteur du flottement
  floatRotate: [-5, -3] as [number, number], // rotation, du bas vers le haut
  tiltX: 4, // basculement à la souris (ordinateur), horizontal
  tiltY: 3, // basculement à la souris, vertical
  /** Largeur du paquet au repos : fraction de la largeur d'écran, et maximum en px. */
  widthVw: 0.56,
  maxWidthPx: 300,
  /** Hauteur maximale du paquet APPROCHÉ, en fraction de la hauteur de la scène. */
  maxZoomedHeight: 0.86,
};

// -----------------------------------------------------------------------------
// 3.2 Approche
// -----------------------------------------------------------------------------
export const APPROACH = {
  ms: 1050,
  ease: [0.2, 0.75, 0.15, 1] as Bezier,
  scaleDesktop: 1.28,
  scalePhone: 1.22,
  phoneMaxWidthPx: 650, // en dessous : « téléphone »
  maxWidthVw: 0.65, // le paquet approché ne dépasse pas 65 % de la largeur d'écran
  cutZoneFadeMs: 700, // apparition de la zone de découpe
  guideSheenMs: 3200, // reflet qui parcourt la ligne lumineuse
  startPulseMs: 2800, // onde du point de départ
};

// -----------------------------------------------------------------------------
// 3.3 Découpe au doigt (logique CorridorCut de la maquette)
// -----------------------------------------------------------------------------
export const CUT = {
  tearLine: 0.108, // hauteur de la ligne de déchirure (dessin du paquet)
  // Retouche 6 : le geste peut commencer bien avant le bord gauche (jusqu'à −45 % de la largeur),
  // pour ne pas avoir à viser le paquet. Une zone invisible capte le doigt sur toute cette bande.
  corridor: { minX: -0.45, maxX: 1.15, minY: 0.015, maxY: 0.24 },
  startMaxX: 0.18, // le geste doit commencer à gauche des 18 % du paquet (avant le bord compris)
  slices: 40, // la largeur est découpée en 40 tranches
  doneX: 0.97, // le doigt doit atteindre 97 % de la largeur…
  doneCoverage: 0.95, // … et avoir parcouru 95 % des tranches
  keyboardMs: 1200, // Espace maintenu : ligne droite tracée en 1 200 ms
  traceWidthPx: 3, // trait blanc
  traceGlowPx: 12, // halo du trait
  liftPx: 7, // le haut du paquet se soulève jusqu'à 7 px…
  liftRotate: -1.5, // … et −1,5° à 100 %
  /** Allègement du tracé pour la forme finale (sans changer la forme visible). */
  simplifyMinPx: 2,
  maxPoints: 150,
};

// -----------------------------------------------------------------------------
// 3.4 Ouverture et sortie des cartes
// -----------------------------------------------------------------------------
export const OPEN = {
  topFly: { x: 200, y: -350, rotate: 65, ms: 1250, ease: [0.18, 0.7, 0.15, 1] as Bezier, fadeMs: 1000 },
  mouthLight: { delayMs: 120, scale: 1.6, riseMs: 800, fadeInMs: 400 },
  musicDuckS: 1.2,
  particles: 70,
  fanAtMs: 650,
  fanParticles: 35,
  fanSpreadPx: 76, // écart entre deux cartes de l'éventail (au plus)
  fanSpreadVw: 0.105, // … et au plus 10,5 % de la largeur d'écran
  fanDropPx: 17, // les cartes du bord descendent un peu
  fanRotateStep: 10, // −20° à +20° pour 5 cartes
  fanStaggerMs: 65,
  fanScale: 0.78, // taille des cartes dans l'éventail (par rapport à la révélation)
  cardMoveMs: 800,
  cardEase: [0.2, 0.75, 0.2, 1] as Bezier,
  packFallAtMs: 1400,
  packFall: { y: 180, scale: 0.9, rotate: 12, ms: 900 },
  stackAtMs: 2350,
  stackOffset: { x: 7, y: -5, rotate: 2 }, // décalage par carte dans la pile
  readyAtMs: 3000,
  breatheMs: 2200, // respiration de la pile si open_pack n'a pas encore répondu
  /** Cartes sortant de l'intérieur du paquet : position de départ. */
  emergeFromYPx: 130,
  emergeScale: 0.55,
};

// -----------------------------------------------------------------------------
// 3.5 Révélation carte par carte
// -----------------------------------------------------------------------------
export const REVEAL = {
  pressScale: 0.982,
  flipDelayMs: 45, // après le son « click »
  flipMs: 580,
  flipMsLegendary: 740,
  flipEase: [0.42, 0, 0.25, 1] as Bezier,
  flipTilt: -1, // léger redressement : −1° → 0°
  sheenDelayMs: 240,
  sheenMs: 850,
  nextMs: 520, // carte révélée qui part vers la gauche…
  nextRotate: -18, // … avec −18°
  nextLockMs: 580, // blocage contre les doubles touchers
  thicknessPx: 1, // tranche : trois couches à 1 px d'écart
  /** Taille de la carte révélée : la plus grande possible, au format 1030 × 1527. */
  cardMaxWidthPx: 420,
  cardSideMarginPx: 32,
  cardReservedHeightPx: 280, // barre du haut, pastille de rareté, bouton, points et décalage de la pile
  /** Aura derrière la carte révélée (halo + rayons), en multiple de la largeur de la carte. */
  auraFadeMs: 700,
  auraSize: 2.4,
  raysSize: 3.4,
  raysStripeDeg: [8, 24] as [number, number], // rayon coloré de 8°, puis vide jusqu'à 24°
  raysAlpha: 0.14, // opacité de la couleur dans un rayon (multipliée par raysOpacity)
  /** Reflet qui balaie la face une fois (blanc) ; reflet holo en plus pour Épique et Légendaire. */
  sheenAlpha: 0.45,
  holoAlpha: 0.55,
  /** Reflet qui suit le doigt ou la souris sur la carte révélée. */
  foilAlpha: 0.14,
};

export type RarityEffect = {
  sound: "flip" | "rare" | "epic" | "legend";
  particles: number;
  /** Couleurs des particules (tokens). */
  particleTokens: string[];
  /** Token de l'aura derrière la carte (null = aucune), et intensités. */
  auraToken: string | null;
  auraOpacity: number;
  rays: boolean;
  raysOpacity: number;
  raysTurnMs: number;
  holo: boolean;
  vibrate: number[] | null;
  duckS: number; // baisse de la musique (0 = aucune)
  lockMs: number; // blocage avant la carte suivante
  soundAtMs: number;
  particlesAtMs: number;
  flipMs: number;
  /** Tranche de la carte pendant le retournement. */
  edgeToken: string;
};

const BASE_EFFECT = {
  rays: false, raysOpacity: 0, raysTurnMs: 30000, holo: false, vibrate: null,
  soundAtMs: 275, particlesAtMs: 320, flipMs: REVEAL.flipMs,
};

/** Effets par rareté. Clé = rarities.code (jamais le nom affiché) ; « gold_ticket » = ticket d'or. */
export const RARITY_EFFECTS: Record<string, RarityEffect> = {
  common: { ...BASE_EFFECT, sound: "flip", particles: 22, particleTokens: ["--kl-text-2", "--kx-or"], auraToken: null, auraOpacity: 0, duckS: 0, lockMs: 650, edgeToken: "--kl-rarity-common" },
  uncommon: { ...BASE_EFFECT, sound: "flip", particles: 22, particleTokens: ["--kl-text-2", "--kx-or"], auraToken: null, auraOpacity: 0, duckS: 0, lockMs: 650, edgeToken: "--kl-rarity-uncommon" },
  rare: { ...BASE_EFFECT, sound: "rare", particles: 55, particleTokens: ["--kl-rarity-rare", "--kl-text"], auraToken: "--kl-rarity-rare", auraOpacity: 0.35, rays: true, raysOpacity: 0.4, duckS: 2.8, lockMs: 800, edgeToken: "--kl-rarity-rare" },
  epic: { ...BASE_EFFECT, sound: "epic", particles: 90, particleTokens: ["--kl-rarity-epic", "--kl-text"], auraToken: "--kl-rarity-epic", auraOpacity: 0.5, rays: true, raysOpacity: 0.65, holo: true, duckS: 2, lockMs: 950, edgeToken: "--kl-rarity-epic" },
  legendary: {
    ...BASE_EFFECT, sound: "legend", particles: 160, particleTokens: ["--kx-or", "--kx-or-clair", "--kl-text"], auraToken: "--kl-rarity-legendary", auraOpacity: 0.6,
    rays: true, raysOpacity: 1, holo: true, vibrate: [30, 60, 40], duckS: 3.6, lockMs: 1250, soundAtMs: 345, particlesAtMs: 390, flipMs: REVEAL.flipMsLegendary, edgeToken: "--kl-rarity-legendary",
  },
};
RARITY_EFFECTS.gold_ticket = { ...RARITY_EFFECTS.legendary, edgeToken: "--kx-or" };

export function effectFor(code: string | null | undefined): RarityEffect {
  return (code && RARITY_EFFECTS[code]) || RARITY_EFFECTS.common;
}

// -----------------------------------------------------------------------------
// 3.6 Récapitulatif et vue en grand
// -----------------------------------------------------------------------------
export const RECAP = {
  fanRotate: 5, // −5° à +5° sur ordinateur
  fanDropPx: 10, // les cartes du bord descendent un peu (ordinateur)
  particles: 55,
  particleTokens: ["--kx-or", "--kx-or-clair", "--kl-text"],
  swipeThresholdPx: 28,
  slideMs: 200,
  slidePx: 40, // petit glissement de la vue en grand
};

// -----------------------------------------------------------------------------
// 3.7 God pack
// -----------------------------------------------------------------------------
export const GOD = {
  openParticlesFactor: 1.5,
};

/** Particules de l'ouverture du paquet (or). */
export const OPEN_PARTICLE_TOKENS = ["--kx-or", "--kx-or-clair", "--kl-text"];

// -----------------------------------------------------------------------------
// 3.8 Particules
// -----------------------------------------------------------------------------
export const PARTICLES = {
  gravity: 0.025,
  sparkEvery: 5, // une particule sur cinq en petite croix scintillante
  dustMax: 45, // poussières or pendant l'ouverture seulement
  dustChance: 0.2, // chance qu'une poussière apparaisse à chaque image
  dustToken: "--kx-or",
  maxDpr: 2,
  speed: [1, 6] as [number, number], // vitesse de départ d'une gerbe (px par image)
  strongSpeed: [2, 10] as [number, number], // gerbe vive (or)
  lift: 2, // élan vers le haut au départ
  decay: [0.005, 0.013] as [number, number], // durée de vie variable
  size: [1, 4] as [number, number],
};

// -----------------------------------------------------------------------------
// 5. Son et musique
// -----------------------------------------------------------------------------
/** Musique d'ouverture : oui sur dev et recette, non par défaut en production (licence à confirmer). */
// Calculé côté serveur : OPENING_MUSIC=on|off force le choix ; sinon, coupée si SUPABASE_ENV=prod.
export function musicEnabled(env: Record<string, string | undefined>): boolean {
  if (env.OPENING_MUSIC === "on" || env.OPENING_MUSIC === "off") return env.OPENING_MUSIC === "on";
  return env.SUPABASE_ENV !== "prod";
}

export const AUDIO = {
  files: {
    music: "/kollex/audio/music-ouverture.mp3",
    tear: "/kollex/audio/tear.mp3",
    click: "/kollex/audio/click.mp3",
    flip: "/kollex/audio/flip.mp3",
    rare: "/kollex/audio/rare.mp3",
    epic: "/kollex/audio/epic.mp3",
    legend: "/kollex/audio/legend.mp3",
    slide: "/kollex/audio/slide.mp3",
  },
  volumes: { tear: 1, click: 0.64, slide: 0.36, flip: 0.34, rare: 0.65, epic: 0.67, legend: 0.74 },
  musicVolume: 0.068,
  musicDuckVolume: 0.033,
  duckDownS: 0.15,
  duckUpS: 0.45,
  muteFadeMs: 40,
  musicFadeOutS: 0.6,
  musicFadeInS: 0.8, // fondu d'entrée de la musique, à l'approche du paquet
  storageKey: "kollek.opening.sound",
};

// -----------------------------------------------------------------------------
// 6. Animations réduites (prefers-reduced-motion)
// -----------------------------------------------------------------------------
export const REDUCED = {
  approachMs: 200,
  transitionMs: 150,
  maxParticles: 15,
  /** Séquence d'ouverture raccourcie : sortie, pile, première carte prête. */
  fanAtMs: 100,
  packFallAtMs: 150,
  stackAtMs: 300,
  readyAtMs: 500,
};
