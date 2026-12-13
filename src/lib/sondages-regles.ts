// Sondages et votes (migration 28) : règles pures (sans base ni Next.js), testées par
// tests/unit/sondages.test.ts. La base revérifie tout (save_poll, vote, get_polls).

import { FUSEAU } from "./commun-regles.ts";

export const QUESTION_MAX = 200;
export const DESCRIPTION_MAX = 1000;
export const CHOIX_MAX = 120;
export const CHOIX_MIN_NB = 2;
export const CHOIX_MAX_NB = 10;

export type VisibiliteResultats = "apres_vote" | "a_la_cloture";

export type Choix = { id: string; label: string; votes: number | null };

/** Un sondage tel que renvoyé par sondages.get_polls(). */
export type Sondage = {
  id: string;
  question: string;
  description: string | null;
  multiple: boolean;
  results_visibility: VisibiliteResultats;
  closes_at: string | null;
  closed_at: string | null;
  created_at: string;
  open: boolean;
  voters: number;
  my_votes: string[];
  results_visible: boolean;
  options: Choix[];
};

type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

const texte = (v: unknown) => (typeof v === "string" ? v : "");
const nettoyer = (v: unknown) => texte(v).replace(/\r\n/g, "\n").trim();
const estTexte = (v: unknown): v is string => typeof v === "string";
const estDate = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));

function lireChoix(v: unknown): Choix | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!estTexte(o.id) || !estTexte(o.label)) return null;
  const votes = typeof o.votes === "number" && Number.isFinite(o.votes) ? o.votes : null;
  return { id: o.id, label: o.label, votes };
}

function lireUn(v: unknown): Sondage | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!estTexte(o.id) || !estTexte(o.question) || !estDate(o.created_at)) return null;
  if (o.results_visibility !== "apres_vote" && o.results_visibility !== "a_la_cloture") return null;
  if (!Array.isArray(o.options) || !Array.isArray(o.my_votes)) return null;
  const options = o.options.map(lireChoix);
  if (options.some((c) => c === null)) return null;
  return {
    id: o.id,
    question: o.question,
    description: estTexte(o.description) ? o.description : null,
    multiple: o.multiple === true,
    results_visibility: o.results_visibility,
    closes_at: estDate(o.closes_at) ? o.closes_at : null,
    closed_at: estDate(o.closed_at) ? o.closed_at : null,
    created_at: o.created_at,
    open: o.open === true,
    voters: typeof o.voters === "number" ? o.voters : 0,
    my_votes: o.my_votes.filter(estTexte),
    results_visible: o.results_visible === true,
    options: options as Choix[],
  };
}

/** Réponse de sondages.get_polls() → sondages ; null si la forme est inattendue. */
export function lireSondages(data: unknown): Sondage[] | null {
  if (!Array.isArray(data)) return null;
  const sondages = data.map(lireUn);
  return sondages.some((s) => s === null) ? null : (sondages as Sondage[]);
}

export type SaisieSondage = {
  question: string;
  description: string | null;
  choix: string[];
  multiple: boolean;
  resultats: VisibiliteResultats;
  /** Dernier jour de vote (AAAA-MM-JJ, heure de Paris), ou null : pas de date de fin. */
  finLe: string | null;
};

/** Champs du formulaire de l'admin → saisie validée (mêmes règles que save_poll). */
export function validerSondage(champs: {
  question: unknown;
  description: unknown;
  choix: unknown[];
  multiple: unknown;
  resultats: unknown;
  finLe: unknown;
}): Resultat<SaisieSondage> {
  const question = nettoyer(champs.question);
  const description = nettoyer(champs.description);
  const choix = champs.choix.map(nettoyer).filter((c) => c !== "");
  const finLe = texte(champs.finLe).trim();
  if (!question) return { ok: false, erreur: "Écrivez la question du sondage." };
  if (question.length > QUESTION_MAX) return { ok: false, erreur: `La question ne doit pas dépasser ${QUESTION_MAX} caractères.` };
  if (description.length > DESCRIPTION_MAX) return { ok: false, erreur: `La précision ne doit pas dépasser ${DESCRIPTION_MAX} caractères.` };
  if (choix.length < CHOIX_MIN_NB) return { ok: false, erreur: `Proposez au moins ${CHOIX_MIN_NB} choix.` };
  if (choix.length > CHOIX_MAX_NB) return { ok: false, erreur: `Proposez ${CHOIX_MAX_NB} choix au plus.` };
  if (choix.some((c) => c.length > CHOIX_MAX)) return { ok: false, erreur: `Un choix ne doit pas dépasser ${CHOIX_MAX} caractères.` };
  if (new Set(choix.map((c) => c.toLocaleLowerCase("fr"))).size < choix.length) return { ok: false, erreur: "Deux choix sont identiques." };
  if (finLe !== "" && (!/^\d{4}-\d{2}-\d{2}$/.test(finLe) || Number.isNaN(Date.parse(`${finLe}T00:00:00Z`)))) {
    return { ok: false, erreur: "Date de fin invalide." };
  }
  const resultats: VisibiliteResultats = champs.resultats === "a_la_cloture" ? "a_la_cloture" : "apres_vote";
  const multiple = champs.multiple === "on" || champs.multiple === "true" || champs.multiple === true;
  return { ok: true, valeur: { question, description: description || null, choix, multiple, resultats, finLe: finLe || null } };
}

/** Date AAAA-MM-JJ à Paris d'un instant. */
export function jourParis(instant: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
}

/**
 * Dernier jour de vote (AAAA-MM-JJ, Paris) d'après closes_at, qui vaut minuit à Paris le
 * lendemain (save_poll) : on recule d'une heure pour retomber dans ce dernier jour.
 */
export function dernierJour(closesAt: string | null): string | null {
  if (!closesAt) return null;
  return jourParis(new Date(Date.parse(closesAt) - 3_600_000));
}

/** « vendredi 12 décembre » (année si elle diffère de l'année en cours). */
export function jourLong(jour: string, maintenant: Date = new Date()): string {
  const d = new Date(`${jour}T12:00:00Z`);
  const memeAnnee = jour.slice(0, 4) === jourParis(maintenant).slice(0, 4);
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", ...(memeAnnee ? {} : { year: "numeric" }) }).format(d);
}

/** État lisible d'un sondage : « Vote jusqu'au vendredi 12 décembre inclus », « Sondage clos »… */
export function phraseEtat(s: Pick<Sondage, "open" | "closes_at">, maintenant: Date = new Date()): string {
  if (!s.open) return "Sondage clos";
  const jour = dernierJour(s.closes_at);
  if (!jour) return "Ouvert";
  if (jour === jourParis(maintenant)) return "Dernier jour pour voter";
  return `Vote jusqu'au ${jourLong(jour, maintenant)} inclus`;
}

export function phraseVotants(n: number): string {
  if (n <= 0) return "Aucun vote pour l'instant";
  return n === 1 ? "1 votant" : `${n} votants`;
}

/** Part des votants qui ont coché ce choix (entier, 0 à 100). */
export function pourcentage(votes: number | null, votants: number): number {
  if (!votes || votants <= 0) return 0;
  return Math.round((votes * 100) / votants);
}

/** Choix en tête (plusieurs en cas d'égalité) ; aucun si personne n'a voté ou résultats cachés. */
export function enTete(options: readonly Choix[]): string[] {
  const max = Math.max(0, ...options.map((o) => o.votes ?? 0));
  return max === 0 ? [] : options.filter((o) => o.votes === max).map((o) => o.id);
}

/** Pourquoi les résultats sont cachés à un salarié (null s'ils sont visibles). */
export function raisonResultatsCaches(s: Pick<Sondage, "results_visible" | "results_visibility">): string | null {
  if (s.results_visible) return null;
  return s.results_visibility === "a_la_cloture"
    ? "Les résultats seront affichés à la clôture du sondage."
    : "Votez pour voir les résultats.";
}

/** Libellé du réglage des résultats (écrans de l'admin). */
export const LIBELLES_RESULTATS: Record<VisibiliteResultats, string> = {
  apres_vote: "Résultats visibles après avoir voté",
  a_la_cloture: "Résultats visibles à la clôture",
};

/** Ordre de l'écran salarié : à voter (ouverts sans vote), ouverts déjà votés, puis clos. */
export function trierSondages(sondages: readonly Sondage[]): { aVoter: Sondage[]; votes: Sondage[]; clos: Sondage[] } {
  return {
    aVoter: sondages.filter((s) => s.open && s.my_votes.length === 0),
    votes: sondages.filter((s) => s.open && s.my_votes.length > 0),
    clos: sondages.filter((s) => !s.open),
  };
}

/**
 * Message d'une erreur de la base : ceux des fonctions de sondages (P0001, 42501) sont écrits
 * pour être lus et s'affichent tels quels ; sinon un message neutre.
 */
export function messageErreur(erreur: { code?: string; message?: string } | null | undefined): string {
  if (erreur && (erreur.code === "P0001" || erreur.code === "42501") && erreur.message) return erreur.message;
  return "Action impossible pour le moment. Réessayez.";
}
