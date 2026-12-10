// Rubrique « Vos droits » (migration 34) : règles pures (sans base ni Next.js), testées par
// tests/unit/droits.test.ts. La base revérifie tout (droits.save_entry).
// Les PDF suivent les règles des documents des élus (elections-regles.ts) : même taille
// maximale, même contrôle du contenu, un dossier par CSE, mais dans leur propre bucket.
import { normaliser } from "./reunions-regles.ts";

export const QUESTION_MAX = 200;
export const REPONSE_MAX = 8000;
/** Bucket privé des documents « Vos droits » (migration 34), un dossier par CSE. */
export const BUCKET_DROITS = "droits-documents";

/** Thèmes, dans l'ordre de la page. */
export const THEMES = {
  mutuelle: "Mutuelle et prévoyance",
  conges: "Congés et absences",
  temps: "Temps de travail",
  salaire: "Salaire et primes",
  accords: "Accords d'entreprise",
  autre: "Autres questions",
} as const;
export type Theme = keyof typeof THEMES;

export type Fiche = {
  id: string;
  topic: Theme;
  title: string;
  body: string | null;
  file_path: string | null;
};

type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

const texte = (v: unknown) => (typeof v === "string" ? v : "");

export function estTheme(v: unknown): v is Theme {
  return typeof v === "string" && Object.hasOwn(THEMES, v);
}

export type SaisieFiche = { theme: Theme; question: string; reponse: string | null };

/**
 * Formulaire d'une fiche → saisie validée (mêmes règles et messages que save_entry).
 * `aUnPdf` : un PDF est joint, ou déjà enregistré et gardé.
 */
export function validerFiche(champs: { theme: unknown; question: unknown; reponse: unknown }, aUnPdf: boolean): Resultat<SaisieFiche> {
  const theme = texte(champs.theme).trim();
  const question = texte(champs.question).trim();
  const reponse = texte(champs.reponse).replace(/\r\n/g, "\n").trim();
  if (!estTheme(theme)) return { ok: false, erreur: "Choisissez un thème." };
  if (!question) return { ok: false, erreur: "Écrivez la question ou le titre du document." };
  if (question.length > QUESTION_MAX) return { ok: false, erreur: `La question ne doit pas dépasser ${QUESTION_MAX} caractères.` };
  if (reponse.length > REPONSE_MAX) return { ok: false, erreur: `La réponse ne doit pas dépasser ${REPONSE_MAX} caractères.` };
  if (!aUnPdf && !reponse) return { ok: false, erreur: "Écrivez la réponse ou ajoutez un document PDF." };
  return { ok: true, valeur: { theme, question, reponse: reponse || null } };
}

export type FiltresDroits = { q: string; theme: Theme | null };

/** Paramètres d'adresse (?q=…&theme=…) → filtres sûrs ; valeurs inconnues ignorées. */
export function lireFiltresDroits(params: Record<string, string | string[] | undefined>): FiltresDroits {
  const un = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const theme = un(params.theme);
  return { q: un(params.q).trim().slice(0, 100), theme: estTheme(theme) ? theme : null };
}

/** Fiches qui répondent aux filtres : tous les mots cherchés, dans la question ou la réponse. */
export function filtrerFiches<T extends Pick<Fiche, "topic" | "title" | "body">>(liste: readonly T[], f: FiltresDroits): T[] {
  const mots = normaliser(f.q).split(/\s+/).filter(Boolean);
  return liste.filter((c) => {
    if (f.theme && c.topic !== f.theme) return false;
    if (!mots.length) return true;
    const cible = normaliser(`${c.title} ${c.body ?? ""}`);
    return mots.every((m) => cible.includes(m));
  });
}

/** Regroupement par thème, dans l'ordre de THEMES ; dans un thème, par question. */
export function parTheme<T extends Pick<Fiche, "topic" | "title">>(liste: readonly T[]): { theme: Theme; libelle: string; fiches: T[] }[] {
  const collateur = new Intl.Collator("fr-FR", { sensitivity: "base", numeric: true });
  return (Object.keys(THEMES) as Theme[])
    .map((theme) => ({
      theme,
      libelle: THEMES[theme],
      fiches: liste.filter((f) => f.topic === theme).sort((a, b) => collateur.compare(a.title, b.title)),
    }))
    .filter((g) => g.fiches.length > 0);
}

/** Thèmes qui ont au moins une fiche (filtre « Thème »), dans l'ordre de THEMES. */
export function themesDisponibles(liste: readonly Pick<Fiche, "topic">[]): Theme[] {
  return (Object.keys(THEMES) as Theme[]).filter((t) => liste.some((f) => f.topic === t));
}
