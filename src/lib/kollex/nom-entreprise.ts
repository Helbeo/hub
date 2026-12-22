// Nom de l'entreprise sur le booster et le dos de carte : nettoyage, coupe en 1 à 3 lignes et
// taille du texte. Calcul pur (largeurs des lettres connues d'avance) : le serveur et le
// navigateur dessinent exactement la même chose, sans mesure à l'écran.

/** Largeur des capitales de Saira italique, graisse 760, largeur 125 % (centièmes de la taille). */
const LARGEURS: Record<string, number> = {};
for (const [lettres, largeur] of [
  [" ", 30], ["'’", 33], [".,", 34], ["IÎÏ", 36], ["!", 38], ["()", 40], ["-", 42], ["1", 45], ["/", 46],
  ["J", 47], ["–", 50], ["+", 58], ["L", 61], ["CFÇ", 65], ["T7", 67], ["EÉÈÊË", 70], ["23", 71], ["SZ", 72],
  ["P5", 73], ["YŸ", 75], ["BGR04", 76], ["V", 77], ["D69", 78], ["UÙÛÜ", 79], ["AKXÀÂÄ8", 80], ["HNOQÔÖ", 82],
  ["&", 84], ["M", 101], ["…", 102], ["@", 108], ["WÆ", 112], ["Œ", 116],
] as const) {
  for (const l of lettres) LARGEURS[l] = largeur;
}
/** Lettre inconnue : comptée large, pour ne jamais déborder. */
const LARGEUR_INCONNUE = 100;

/** Hauteur d'une capitale et interligne, en fraction de la taille du texte. */
export const CAPITALE = 0.69;
export const INTERLIGNE = 0.98;
const LIGNES_MAX = 3;
/** Au-delà, le nom est coupé (platform.organizations.name va jusqu'à 120 caractères). */
export const LONGUEUR_MAX = 60;

export type NomCompose = { lignes: string[]; taille: number; hauteur: number };

export const largeur = (texte: string) =>
  [...texte].reduce((total, l) => total + (LARGEURS[l] ?? LARGEUR_INCONNUE), 0) / 100;

/** « CSE Lefort & Fils », « CSE de Novéa » → « LEFORT & FILS », « NOVÉA ». */
export function nomAffiche(nom: string): string {
  const propre = nom.trim().replace(/\s+/g, " ");
  const sansCse = propre.replace(/^CSE\s+(?:(?:du|des|de)\s+|d['’]\s*)?/i, "") || propre;
  const lettres = [...sansCse.toLocaleUpperCase("fr")];
  return lettres.length > LONGUEUR_MAX ? `${lettres.slice(0, LONGUEUR_MAX - 1).join("").trimEnd()}…` : lettres.join("");
}

/** Répartit les mots sur `n` lignes de largeurs les plus proches possible. */
function repartir(mots: string[], n: number): { lignes: string[]; max: number } | null {
  if (mots.length < n) return null;
  const joindre = (m: string[]) => m.reduce((s, mot) => s + (s && !s.endsWith("-") ? " " : "") + mot, "");
  if (n === 1) {
    const ligne = joindre(mots);
    return { lignes: [ligne], max: largeur(ligne) };
  }
  let meilleur: { lignes: string[]; max: number } | null = null;
  for (let i = 1; i <= mots.length - n + 1; i++) {
    const debut = joindre(mots.slice(0, i));
    const suite = repartir(mots.slice(i), n - 1);
    if (!suite) continue;
    const max = Math.max(largeur(debut), suite.max);
    if (!meilleur || max < meilleur.max) meilleur = { lignes: [debut, ...suite.lignes], max };
  }
  return meilleur;
}

/** Le texte le plus grand possible dans le cadre donné ; une ligne de plus seulement si elle y gagne. */
export function composerNom(nom: string, cadre: { largeur: number; hauteur: number; tailleMax: number }): NomCompose {
  const texte = nomAffiche(nom);
  // Coupe possible aux espaces et après un trait d'union.
  const mots = texte.split(" ").flatMap((mot) => mot.match(/[^-]+-?|-/g) ?? []);
  let meilleur: NomCompose = { lignes: [], taille: 0, hauteur: 0 };
  for (let n = 1; n <= LIGNES_MAX; n++) {
    const essai = repartir(mots, n);
    if (!essai) break;
    const lignesHautes = (n - 1) * INTERLIGNE + CAPITALE;
    const taille = Math.min(cadre.tailleMax, cadre.largeur / essai.max, cadre.hauteur / lignesHautes);
    if (taille > meilleur.taille * 1.12) meilleur = { lignes: essai.lignes, taille, hauteur: taille * lignesHautes };
  }
  return meilleur;
}
