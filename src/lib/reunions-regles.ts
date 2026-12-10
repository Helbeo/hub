// Rubrique « Comptes rendus » (migration 33) : règles pures (sans base ni Next.js), testées
// par tests/unit/reunions.test.ts. La base revérifie tout (reunions.save_minutes).
// Les PDF suivent les règles des documents des élus (elections-regles.ts) : même taille
// maximale, même contrôle du contenu, un dossier par CSE, mais dans leur propre bucket.
import { ajouterJours } from "./invitations.ts";

export const TITRE_MAX = 120;
export const RESUME_MAX = 5000;
/** Bucket privé des comptes rendus (migration 33), un dossier par CSE. */
export const BUCKET_COMPTES_RENDUS = "reunions-documents";

export const TYPES_REUNION = {
  ordinaire: "Réunion ordinaire",
  extraordinaire: "Réunion extraordinaire",
  cssct: "CSSCT",
  autre: "Autre réunion",
} as const;
export type TypeReunion = keyof typeof TYPES_REUNION;

export type CompteRendu = {
  id: string;
  title: string;
  meeting_date: string; // AAAA-MM-JJ
  kind: TypeReunion;
  summary: string | null;
  file_path: string | null;
};

type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

const texte = (v: unknown) => (typeof v === "string" ? v : "");
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function estTypeReunion(v: unknown): v is TypeReunion {
  return typeof v === "string" && Object.hasOwn(TYPES_REUNION, v);
}

export type SaisieCompteRendu = { titre: string; date: string; type: TypeReunion; resume: string | null };

/**
 * Formulaire d'un compte rendu → saisie validée (mêmes règles et messages que save_minutes).
 * `aUnPdf` : un PDF est joint, ou déjà enregistré et gardé.
 */
export function validerCompteRendu(
  champs: { titre: unknown; date: unknown; type: unknown; resume: unknown },
  aUnPdf: boolean,
  aujourdhui: string,
): Resultat<SaisieCompteRendu> {
  const titre = texte(champs.titre).trim();
  const date = texte(champs.date).trim();
  const type = texte(champs.type).trim();
  const resume = texte(champs.resume).replace(/\r\n/g, "\n").trim();
  if (!titre) return { ok: false, erreur: "Donnez un titre au compte rendu." };
  if (titre.length > TITRE_MAX) return { ok: false, erreur: `Le titre ne doit pas dépasser ${TITRE_MAX} caractères.` };
  if (!DATE_RE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return { ok: false, erreur: "Indiquez la date de la réunion." };
  if (date > ajouterJours(aujourdhui, 366)) return { ok: false, erreur: "Date de réunion invalide." };
  if (!estTypeReunion(type)) return { ok: false, erreur: "Choisissez le type de réunion." };
  if (resume.length > RESUME_MAX) return { ok: false, erreur: `Le résumé ne doit pas dépasser ${RESUME_MAX} caractères.` };
  if (!aUnPdf && !resume) return { ok: false, erreur: "Ajoutez le PDF du compte rendu ou un résumé." };
  return { ok: true, valeur: { titre, date, type, resume: resume || null } };
}

/** Texte sans accents ni majuscules, pour la recherche. */
export function normaliser(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export type Filtres = { q: string; type: TypeReunion | null; annee: string | null };

/** Paramètres d'adresse (?q=…&type=…&annee=…) → filtres sûrs ; valeurs inconnues ignorées. */
export function lireFiltres(params: Record<string, string | string[] | undefined>): Filtres {
  const un = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const q = un(params.q).trim().slice(0, 100);
  const type = un(params.type);
  const annee = un(params.annee);
  return { q, type: estTypeReunion(type) ? type : null, annee: /^\d{4}$/.test(annee) ? annee : null };
}

/** Comptes rendus qui répondent aux filtres : tous les mots cherchés, dans le titre ou le résumé. */
export function filtrerComptesRendus<T extends Pick<CompteRendu, "title" | "summary" | "kind" | "meeting_date">>(liste: readonly T[], f: Filtres): T[] {
  const mots = normaliser(f.q).split(/\s+/).filter(Boolean);
  return liste.filter((c) => {
    if (f.type && c.kind !== f.type) return false;
    if (f.annee && !c.meeting_date.startsWith(f.annee)) return false;
    if (!mots.length) return true;
    const cible = normaliser(`${c.title} ${c.summary ?? ""}`);
    return mots.every((m) => cible.includes(m));
  });
}

/** Plus récent d'abord ; à date égale, par titre. */
export function trierComptesRendus<T extends Pick<CompteRendu, "title" | "meeting_date">>(liste: readonly T[]): T[] {
  const collateur = new Intl.Collator("fr-FR", { sensitivity: "base" });
  return [...liste].sort((a, b) => b.meeting_date.localeCompare(a.meeting_date) || collateur.compare(a.title, b.title));
}

/** Années qui ont au moins un compte rendu, la plus récente d'abord (filtre « Année »). */
export function anneesDisponibles(liste: readonly Pick<CompteRendu, "meeting_date">[]): string[] {
  return [...new Set(liste.map((c) => c.meeting_date.slice(0, 4)))].sort().reverse();
}

/** Regroupement par année, dans l'ordre de la liste (déjà triée). */
export function parAnnee<T extends Pick<CompteRendu, "meeting_date">>(liste: readonly T[]): { annee: string; comptesRendus: T[] }[] {
  const groupes: { annee: string; comptesRendus: T[] }[] = [];
  for (const c of liste) {
    const annee = c.meeting_date.slice(0, 4);
    const dernier = groupes.at(-1);
    if (dernier?.annee === annee) dernier.comptesRendus.push(c);
    else groupes.push({ annee, comptesRendus: [c] });
  }
  return groupes;
}
