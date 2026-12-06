// Règles d'affichage de JARGO (J1), sans dépendance à Next ni à Supabase : testées seules
// (tests/unit/jargo.test.ts). Le serveur (jargo.submit_guess) reste seul juge : il vérifie
// le mot, le dictionnaire et le nombre d'essais, et calcule les couleurs. Le navigateur
// ne connaît jamais le mot du jour avant la fin de la partie.

/** Couleur d'une lettre, telle que la base la renvoie : 2 bien placée, 1 mal placée, 0 absente. */
export type Couleur = "bien" | "mal" | "absente";

export type Essai = { word: string; pattern: string };

/** État de la partie du jour, renvoyé par jargo.today() et jargo.submit_guess(). */
export type EtatJargo = {
  day: string;
  length: number;
  max_attempts: number;
  status: "en_cours" | "gagne" | "perdu";
  guesses: Essai[];
  solution: string | null;
};

export const LONGUEUR = 5;
export const ESSAIS_MAX = 6;

/** Clavier AZERTY français ; « Entrée » et « Effacer » encadrent la dernière rangée. */
export const CLAVIER: readonly (readonly string[])[] = [
  ["A", "Z", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["Q", "S", "D", "F", "G", "H", "J", "K", "L", "M"],
  ["Entrée", "W", "X", "C", "V", "B", "N", "Effacer"],
];

/** Même règle que jargo_private.normalize : sans accents, œ → OE, æ → AE, majuscules. */
export function normaliser(saisie: string): string {
  return saisie
    .trim()
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase();
}

/** Touche du clavier physique → lettre A-Z (accents retirés), sinon null. */
export function lettreDeTouche(touche: string): string | null {
  if ([...touche].length !== 1) return null;
  const n = normaliser(touche);
  return /^[A-Z]$/.test(n) ? n : null;
}

export function couleurs(pattern: string): Couleur[] {
  return [...pattern].map((c) => (c === "2" ? "bien" : c === "1" ? "mal" : "absente"));
}

const RANG: Record<Couleur, number> = { absente: 0, mal: 1, bien: 2 };

/** Meilleure couleur connue de chaque lettre jouée, pour colorer le clavier. */
export function couleursClavier(essais: readonly Essai[]): Map<string, Couleur> {
  const res = new Map<string, Couleur>();
  for (const { word, pattern } of essais) {
    const c = couleurs(pattern);
    [...word].forEach((lettre, i) => {
      const avant = res.get(lettre);
      if (!avant || RANG[c[i]] > RANG[avant]) res.set(lettre, c[i]);
    });
  }
  return res;
}

/** Résultat à partager, sans le mot : une ligne de carrés par essai. */
export function resultatAPartager(etat: EtatJargo): string {
  const score = etat.status === "gagne" ? `${etat.guesses.length}/${etat.max_attempts}` : `X/${etat.max_attempts}`;
  const carre: Record<Couleur, string> = { bien: "🟩", mal: "🟨", absente: "⬛" };
  const lignes = etat.guesses.map((g) => couleurs(g.pattern).map((c) => carre[c]).join(""));
  return [`JARGO ${formaterJour(etat.day)} ${score}`, ...lignes].join("\n");
}

/** « 2026-12-06 » → « 06/12/2026 ». */
export function formaterJour(jour: string): string {
  const [a, m, j] = jour.split("-");
  return a && m && j ? `${j}/${m}/${a}` : jour;
}

/** Message de la base → texte affiché (clé fixe ; tout le reste : message neutre). */
export function messageErreur(message: string | undefined): string {
  switch (message) {
    case "Mot de 5 lettres attendu.":
      return "Il faut un mot de 5 lettres.";
    case "Mot absent du dictionnaire.":
      return "Ce mot n'est pas dans le dictionnaire.";
    case "Partie terminée.":
      return "La partie du jour est terminée. Un nouveau mot vous attend demain.";
    default:
      return "Le mot n'a pas pu être joué. Réessayez.";
  }
}

/** Contrôle de forme de l'état reçu de la base (tout autre contenu est refusé). */
export function estEtatJargo(v: unknown): v is EtatJargo {
  if (!v || typeof v !== "object") return false;
  const e = v as Record<string, unknown>;
  return (
    typeof e.day === "string" &&
    typeof e.length === "number" &&
    typeof e.max_attempts === "number" &&
    (e.status === "en_cours" || e.status === "gagne" || e.status === "perdu") &&
    Array.isArray(e.guesses) &&
    e.guesses.every(
      (g) => g && typeof g.word === "string" && typeof g.pattern === "string" && /^[012]+$/.test(g.pattern),
    ) &&
    (e.solution === null || typeof e.solution === "string")
  );
}
