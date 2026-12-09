// Règles d'affichage de JARGO (J1), sans dépendance à Next ni à Supabase : testées seules
// (tests/unit/jargo.test.ts). Le serveur (jargo.submit_guess) reste seul juge : il vérifie
// le mot, le dictionnaire et le nombre d'essais, et calcule les couleurs. Le navigateur
// ne connaît jamais le mot du jour avant la fin de la partie.

/** Couleur d'une lettre, telle que la base la renvoie : 2 bien placée, 1 mal placée, 0 absente. */
export type Couleur = "bien" | "mal" | "absente";

export type Essai = { word: string; pattern: string };

/** État de la partie du jour, tel que l'écran l'affiche (lu par lireEtat). */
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
    case "Mot inconnu.":
      return "Ce mot n'est pas dans le dictionnaire.";
    case "Partie terminée.":
      return "La partie du jour est terminée. Un nouveau mot vous attend demain.";
    default:
      return "Le mot n'a pas pu être joué. Réessayez.";
  }
}

/**
 * État reçu de la base (jargo.get_today / jargo.submit_guess, contrat du socle JARGO :
 * docs/phases/plan-j1.md) → état de l'écran ; null si la forme est inattendue.
 * Base : {day, word_length, max_attempts, status: a_jouer|en_cours|gagnee|perdue,
 * attempts, guesses: [{word, feedback}], solution (seulement partie finie)}.
 */
export function lireEtat(v: unknown): EtatJargo | null {
  if (!v || typeof v !== "object") return null;
  const e = v as Record<string, unknown>;
  const statuts = { a_jouer: "en_cours", en_cours: "en_cours", gagnee: "gagne", perdue: "perdu" } as const;
  const status = typeof e.status === "string" ? statuts[e.status as keyof typeof statuts] : undefined;
  if (
    typeof e.day !== "string" ||
    typeof e.word_length !== "number" ||
    typeof e.max_attempts !== "number" ||
    !status ||
    !Array.isArray(e.guesses) ||
    !(e.solution === null || e.solution === undefined || typeof e.solution === "string")
  ) {
    return null;
  }
  const guesses: Essai[] = [];
  for (const g of e.guesses as unknown[]) {
    const x = g as Record<string, unknown> | null;
    if (!x || typeof x.word !== "string" || typeof x.feedback !== "string" || !/^[012]+$/.test(x.feedback)) return null;
    guesses.push({ word: x.word, pattern: x.feedback });
  }
  return {
    day: e.day,
    length: e.word_length,
    max_attempts: e.max_attempts,
    status,
    guesses,
    solution: typeof e.solution === "string" ? e.solution : null,
  };
}

/** Partie terminée ou en cours, telle que lue dans jargo.games (statistiques du joueur). */
export type PartieJouee = { day: string; status: "en_cours" | "gagnee" | "perdue"; attempts: number };

export type StatsJargo = {
  parties: number;
  victoires: number;
  /** Pourcentage de victoires, arrondi (0 sans partie terminée). */
  pourcentage: number;
  serieActuelle: number;
  meilleureSerie: number;
  /** Victoires en 1, 2… 6 essais (index 0 = 1 essai). */
  repartition: number[];
  echecs: number;
};

/** Lecture contrôlée des lignes de jargo.games (forme inattendue : ignorée). */
export function lireParties(v: unknown): PartieJouee[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const p = x as Record<string, unknown> | null;
    if (
      !p ||
      typeof p.day !== "string" ||
      typeof p.attempts !== "number" ||
      (p.status !== "en_cours" && p.status !== "gagnee" && p.status !== "perdue")
    ) {
      return [];
    }
    return [{ day: p.day, status: p.status, attempts: p.attempts }];
  });
}

/** Nombre de jours entre deux dates « AAAA-MM-JJ » (b − a). */
function ecartJours(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/**
 * Statistiques du joueur : ses parties enregistrées, complétées par la partie du jour
 * telle que l'écran la voit (à jour dès le dernier essai, sans relire la base).
 * Série : victoires sur des jours qui se suivent ; une défaite ou un jour sans partie
 * terminée la coupe. La série actuelle compte jusqu'à aujourd'hui, ou jusqu'à hier tant
 * que la partie du jour n'est pas finie.
 */
export function calculerStats(parties: readonly PartieJouee[], jour: EtatJargo): StatsJargo {
  const parJour = new Map<string, PartieJouee>();
  for (const p of parties) parJour.set(p.day, p);
  if (jour.status !== "en_cours") {
    parJour.set(jour.day, {
      day: jour.day,
      status: jour.status === "gagne" ? "gagnee" : "perdue",
      attempts: jour.guesses.length,
    });
  }
  const finies = [...parJour.values()].filter((p) => p.status !== "en_cours").sort((a, b) => a.day.localeCompare(b.day));

  const repartition = Array.from({ length: ESSAIS_MAX }, () => 0);
  let victoires = 0;
  let meilleureSerie = 0;
  let serie = 0;
  let precedent: string | null = null;
  for (const p of finies) {
    if (p.status === "gagnee") {
      victoires++;
      if (p.attempts >= 1 && p.attempts <= ESSAIS_MAX) repartition[p.attempts - 1]++;
      serie = precedent !== null && serie > 0 && ecartJours(precedent, p.day) === 1 ? serie + 1 : 1;
      meilleureSerie = Math.max(meilleureSerie, serie);
    } else {
      serie = 0;
    }
    precedent = p.day;
  }
  // La série en cours n'est « actuelle » que si sa dernière victoire est d'aujourd'hui ou d'hier.
  const derniere = finies.at(-1);
  const serieActuelle = derniere && derniere.status === "gagnee" && ecartJours(derniere.day, jour.day) <= 1 ? serie : 0;

  return {
    parties: finies.length,
    victoires,
    pourcentage: finies.length ? Math.round((victoires / finies.length) * 100) : 0,
    serieActuelle,
    meilleureSerie,
    repartition,
    echecs: finies.length - victoires,
  };
}

// -----------------------------------------------------------------------------
// J2 : résumé du CSE (jargo.get_summary) et badges. Seulement des comptes et des rangs :
// la base ne renvoie jamais la solution du jour ni un mot essayé (72_jargo_resume.test.sql).
// -----------------------------------------------------------------------------

/** Position du joueur un jour donné (présente seulement si sa partie est terminée). */
export type PositionJour = {
  /** Rang parmi ceux qui ont trouvé (1 = premier), null si perdu. */
  rang: number | null;
  /** Autres joueurs du CSE ayant fini ce jour-là. */
  autres: number;
  /** % de ces autres joueurs ayant fait moins bien (null s'il n'y en a aucun). */
  mieuxQue: number | null;
};

export type ResumeJour = {
  day: string;
  joueurs: number;
  finies: number;
  trouve: number;
  perdues: number;
  /** Victoires en 1, 2… 6 essais (index 0 = 1 essai). */
  repartition: number[];
  moi: PositionJour | null;
};

export type BadgeObtenu = { code: CodeBadge; nombre: number; dernierJour: string };

export type ResumeJargo = {
  aujourdhui: ResumeJour;
  /** Veille : null s'il n'y a pas eu de mot hier dans le CSE. */
  hier: (ResumeJour & { solution: string }) | null;
  badges: BadgeObtenu[];
};

export const CODES_BADGES = [
  "premier",
  "un_coup",
  "deux_coups",
  "dernier_coup",
  "pas_trouve",
  "mieux_50",
  "mieux_90",
  "seul",
  "leve_tot",
  "serie_3",
  "serie_7",
  "serie_30",
  "fidele_10",
  "fidele_50",
  "fidele_100",
] as const;
export type CodeBadge = (typeof CODES_BADGES)[number];

/** Catalogue des badges, dans l'ordre d'affichage (règles : migration 18). */
export const BADGES: Record<CodeBadge, { nom: string; description: string }> = {
  premier: { nom: "Premier !", description: "Premier du CSE à trouver le mot du jour." },
  un_coup: { nom: "Du premier coup", description: "Mot trouvé au premier essai." },
  deux_coups: { nom: "Coup double", description: "Mot trouvé en 2 essais." },
  dernier_coup: { nom: "Sur le fil", description: "Mot trouvé au 6e et dernier essai." },
  pas_trouve: { nom: "Ce sera pour demain", description: "Mot pas trouvé en 6 essais." },
  mieux_50: {
    nom: "Haut du panier",
    description: "Mieux que la moitié des joueurs du CSE (4 joueurs au moins). Attribué le lendemain.",
  },
  mieux_90: {
    nom: "Top 10 %",
    description: "Mieux que 90 % des joueurs du CSE (4 joueurs au moins). Attribué le lendemain.",
  },
  seul: {
    nom: "Seul au monde",
    description: "Seul du CSE à trouver le mot (3 joueurs au moins). Attribué le lendemain.",
  },
  leve_tot: { nom: "Lève-tôt", description: "Mot trouvé avant 8 h." },
  serie_3: { nom: "Série de 3", description: "Mot trouvé 3 jours d'affilée." },
  serie_7: { nom: "Série de 7", description: "Mot trouvé 7 jours d'affilée." },
  serie_30: { nom: "Série de 30", description: "Mot trouvé 30 jours d'affilée." },
  fidele_10: { nom: "Habitué", description: "10 parties jouées." },
  fidele_50: { nom: "Fidèle", description: "50 parties jouées." },
  fidele_100: { nom: "Légende", description: "100 parties jouées." },
};

const entier = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

function lireJour(v: unknown): ResumeJour | null {
  if (!v || typeof v !== "object") return null;
  const j = v as Record<string, unknown>;
  const [joueurs, finies, trouve, perdues] = [j.players, j.finished, j.found, j.lost].map(entier);
  const repartition = Array.isArray(j.distribution) ? j.distribution.map(entier) : [];
  if (
    typeof j.day !== "string" ||
    joueurs === null ||
    finies === null ||
    trouve === null ||
    perdues === null ||
    repartition.length !== ESSAIS_MAX ||
    repartition.some((n) => n === null)
  ) {
    return null;
  }
  let moi: PositionJour | null = null;
  if (j.me && typeof j.me === "object") {
    const m = j.me as Record<string, unknown>;
    const autres = entier(m.others);
    if (autres === null) return null;
    moi = { rang: entier(m.rank), autres, mieuxQue: entier(m.better_than) };
  }
  return { day: j.day, joueurs, finies, trouve, perdues, repartition: repartition as number[], moi };
}

/** Résumé reçu de la base → résumé de l'écran ; null si la forme est inattendue. */
export function lireResume(v: unknown): ResumeJargo | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const aujourdhui = lireJour(r.today);
  if (!aujourdhui) return null;
  let hier: ResumeJargo["hier"] = null;
  if (r.yesterday) {
    const h = lireJour(r.yesterday);
    const solution = (r.yesterday as Record<string, unknown>).solution;
    if (!h || typeof solution !== "string") return null;
    hier = { ...h, solution };
  }
  if (!Array.isArray(r.badges)) return null;
  const badges = r.badges.flatMap((b): BadgeObtenu[] => {
    const x = b as Record<string, unknown> | null;
    const nombre = entier(x?.count);
    if (!x || !CODES_BADGES.includes(x.code as CodeBadge) || !nombre || typeof x.last_day !== "string") return [];
    return [{ code: x.code as CodeBadge, nombre, dernierJour: x.last_day }];
  });
  return { aujourdhui, hier, badges };
}

/** 1 → « 1er », 2 → « 2e ». */
export function ordinal(n: number): string {
  return n === 1 ? "1er" : `${n}e`;
}

/** « 1 joueur », « 3 joueurs ». */
export function pluriel(n: number, mot: string): string {
  return `${n} ${mot}${n > 1 ? "s" : ""}`;
}

/** Phrases de comparaison d'une partie terminée, pour l'écran de fin. */
export function phrasesComparaison(p: PositionJour): string[] {
  const res: string[] = [];
  if (p.rang !== null) res.push(p.rang === 1 ? "Vous êtes le premier du CSE à trouver le mot !" : `Vous êtes le ${ordinal(p.rang)} du CSE à trouver le mot.`);
  if (p.autres === 0) res.push("Personne d'autre n'a encore fini : revenez plus tard pour vous comparer.");
  else if (p.mieuxQue !== null) {
    const s = p.autres > 1 ? "s" : "";
    res.push(`Mieux que ${p.mieuxQue} % des joueurs du CSE (${p.autres} autre${s} joueur${s} ${s ? "ont" : "a"} fini).`);
  }
  return res;
}

/** Badges obtenus le jour donné (pour « Nouveau badge » en fin de partie). */
export function badgesDuJour(badges: readonly BadgeObtenu[], jour: string): CodeBadge[] {
  return badges.filter((b) => b.dernierJour === jour).map((b) => b.code);
}

// -----------------------------------------------------------------------------
// J3 : présentation des badges (médailles) et célébration des badges débloqués.
// -----------------------------------------------------------------------------

/** Famille d'un badge : donne la couleur de sa médaille (tokens --jg-badge-*). */
export type FamilleBadge = "exploit" | "classement" | "serie" | "fidelite" | "consolation";

export const FAMILLE_BADGE: Record<CodeBadge, FamilleBadge> = {
  premier: "exploit",
  un_coup: "exploit",
  deux_coups: "exploit",
  dernier_coup: "exploit",
  leve_tot: "exploit",
  pas_trouve: "consolation",
  mieux_50: "classement",
  mieux_90: "classement",
  seul: "classement",
  serie_3: "serie",
  serie_7: "serie",
  serie_30: "serie",
  fidele_10: "fidelite",
  fidele_50: "fidelite",
  fidele_100: "fidelite",
};

/** Palier (1 à 3 étoiles) des badges qui progressent : séries et parties jouées. */
export const PALIER_BADGE: Partial<Record<CodeBadge, 1 | 2 | 3>> = {
  serie_3: 1,
  serie_7: 2,
  serie_30: 3,
  fidele_10: 1,
  fidele_50: 2,
  fidele_100: 3,
};

/** Badges déjà montrés au joueur : nombre d'obtentions par code (mémorisé dans le navigateur). */
export type BadgesVus = Partial<Record<CodeBadge, number>>;

export function badgesVus(badges: readonly BadgeObtenu[]): BadgesVus {
  return Object.fromEntries(badges.map((b) => [b.code, b.nombre]));
}

/** Lecture prudente de la mémoire du navigateur : null si absente ou illisible. */
export function lireBadgesVus(texte: string | null): BadgesVus | null {
  if (!texte) return null;
  try {
    const v: unknown = JSON.parse(texte);
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const res: BadgesVus = {};
    for (const [code, n] of Object.entries(v)) {
      if (CODES_BADGES.includes(code as CodeBadge) && entier(n) !== null) res[code as CodeBadge] = n as number;
    }
    return res;
  } catch {
    return null;
  }
}

/** Badges à célébrer : obtenus (ou obtenus une fois de plus) depuis la dernière visite, dans l'ordre du catalogue. */
export function badgesACelebrer(badges: readonly BadgeObtenu[], vus: BadgesVus): CodeBadge[] {
  const obtenus = new Map(badges.map((b) => [b.code, b.nombre]));
  return CODES_BADGES.filter((code) => (obtenus.get(code) ?? 0) > (vus[code] ?? 0));
}
