// Élections et candidats (migration 32, rubrique « Vos élus ») : règles pures (sans base ni
// Next.js), testées par tests/unit/elections.test.ts. La base revérifie tout
// (elus.save_election, elus.save_candidate_list).

export const TITRE_MAX = 120;
export const MODALITES_MAX = 2000;
export const LIEN_MAX = 500;
export const LISTE_NOM_MAX = 80;
export const COLLEGE_MAX = 60;
export const CANDIDAT_NOM_MAX = 80;
export const CANDIDAT_POSTE_MAX = 80;
export const CANDIDATS_MAX = 100;
/**
 * Profession de foi : PDF, 3,5 Mo au plus. Le bucket accepte 10 Mo, mais le fichier passe
 * par une Server Action (limite de 4 Mo dans next.config.ts, 4,5 Mo par requête sur Vercel).
 */
export const DOCUMENT_MAX_OCTETS = 3.5 * 1024 * 1024;
export const DOCUMENT_MAX_LIBELLE = "3,5 Mo";
/** Bucket privé des documents de la rubrique (migration 32), un dossier par CSE. */
export const BUCKET_DOCUMENTS = "elus-documents";
/** Une élection reste affichée aux salariés jusqu'à 30 jours après son dernier tour. */
export const AFFICHAGE_APRES_JOURS = 30;

export type Election = {
  id: string;
  title: string;
  first_round: string; // AAAA-MM-JJ
  second_round: string | null;
  description: string | null;
  url: string | null;
};

export type Candidat = { full_name: string; mandate: "titulaire" | "suppleant"; position: number; job_title: string | null };

export type ListeCandidats = {
  id: string;
  election_id: string;
  name: string;
  college: string | null;
  manifesto_path: string | null;
  candidats: Candidat[];
};

type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

const texte = (v: unknown) => (typeof v === "string" ? v : "");
const ligne = (v: unknown) => texte(v).trim();
const zone = (v: unknown) => texte(v).replace(/\r\n/g, "\n").trim();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LIEN_RE = /^https:\/\/[^\s/?#]+\.[^\s]*$/;

function dateValide(d: string): boolean {
  return DATE_RE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
}

/** Lien sûr à mettre dans un href (https seulement) ; null sinon. */
export function lienSur(url: string | null | undefined): string | null {
  return url && url.length <= LIEN_MAX && LIEN_RE.test(url) ? url : null;
}

export type SaisieElection = { titre: string; premierTour: string; secondTour: string | null; modalites: string | null; lien: string | null };

/** Formulaire d'une élection → saisie validée (mêmes règles que save_election). */
export function validerElection(champs: { titre: unknown; premierTour: unknown; secondTour: unknown; modalites: unknown; lien: unknown }): Resultat<SaisieElection> {
  const titre = ligne(champs.titre);
  const premierTour = ligne(champs.premierTour);
  const secondTour = ligne(champs.secondTour);
  const modalites = zone(champs.modalites);
  const lien = ligne(champs.lien);
  if (!titre) return { ok: false, erreur: "Donnez un titre à l'élection." };
  if (titre.length > TITRE_MAX) return { ok: false, erreur: `Le titre ne doit pas dépasser ${TITRE_MAX} caractères.` };
  if (!dateValide(premierTour)) return { ok: false, erreur: "Indiquez la date du premier tour." };
  if (secondTour && !dateValide(secondTour)) return { ok: false, erreur: "Date du second tour invalide." };
  if (secondTour && secondTour <= premierTour) return { ok: false, erreur: "Le second tour doit avoir lieu après le premier." };
  if (modalites.length > MODALITES_MAX) return { ok: false, erreur: `Les modalités ne doivent pas dépasser ${MODALITES_MAX} caractères.` };
  if (lien && !lienSur(lien)) return { ok: false, erreur: "Le lien doit être une adresse complète commençant par https://" };
  return { ok: true, valeur: { titre, premierTour, secondTour: secondTour || null, modalites: modalites || null, lien: lien || null } };
}

export type CandidatSaisi = { full_name: string; mandate: "titulaire" | "suppleant"; job_title: string | null };

/**
 * Candidats saisis dans une zone de texte : un par ligne, dans l'ordre de la liste,
 * « Prénom Nom » ou « Prénom Nom, poste ou service ». Lignes vides ignorées.
 */
export function lireCandidats(saisie: unknown, mandate: "titulaire" | "suppleant"): Resultat<CandidatSaisi[]> {
  const lignes = zone(saisie).split("\n").map((l) => l.trim()).filter(Boolean);
  const candidats: CandidatSaisi[] = [];
  for (const l of lignes) {
    const virgule = l.indexOf(",");
    const nom = (virgule < 0 ? l : l.slice(0, virgule)).trim();
    const poste = virgule < 0 ? "" : l.slice(virgule + 1).trim();
    if (!nom) return { ok: false, erreur: "Chaque candidat doit avoir un nom." };
    if (nom.length > CANDIDAT_NOM_MAX) return { ok: false, erreur: `Le nom d'un candidat ne doit pas dépasser ${CANDIDAT_NOM_MAX} caractères.` };
    if (poste.length > CANDIDAT_POSTE_MAX) return { ok: false, erreur: `Le poste d'un candidat ne doit pas dépasser ${CANDIDAT_POSTE_MAX} caractères.` };
    candidats.push({ full_name: nom, mandate, job_title: poste || null });
  }
  return { ok: true, valeur: candidats };
}

/** Candidats d'une liste → texte de la zone de saisie (inverse de lireCandidats). */
export function ecrireCandidats(candidats: readonly Candidat[], mandate: "titulaire" | "suppleant"): string {
  return candidats
    .filter((c) => c.mandate === mandate)
    .sort((a, b) => a.position - b.position)
    .map((c) => (c.job_title ? `${c.full_name}, ${c.job_title}` : c.full_name))
    .join("\n");
}

export type SaisieListe = { nom: string; college: string | null; candidats: CandidatSaisi[] };

/** Formulaire d'une liste → saisie validée (mêmes règles que save_candidate_list). */
export function validerListe(champs: { nom: unknown; college: unknown; titulaires: unknown; suppleants: unknown }): Resultat<SaisieListe> {
  const nom = ligne(champs.nom);
  const college = ligne(champs.college);
  if (!nom) return { ok: false, erreur: "Indiquez le nom de la liste." };
  if (nom.length > LISTE_NOM_MAX) return { ok: false, erreur: `Le nom de la liste ne doit pas dépasser ${LISTE_NOM_MAX} caractères.` };
  if (college.length > COLLEGE_MAX) return { ok: false, erreur: `Le collège ne doit pas dépasser ${COLLEGE_MAX} caractères.` };
  const titulaires = lireCandidats(champs.titulaires, "titulaire");
  if (!titulaires.ok) return titulaires;
  const suppleants = lireCandidats(champs.suppleants, "suppleant");
  if (!suppleants.ok) return suppleants;
  const candidats = [...titulaires.valeur, ...suppleants.valeur];
  if (candidats.length > CANDIDATS_MAX) return { ok: false, erreur: `Une liste compte au plus ${CANDIDATS_MAX} candidats.` };
  return { ok: true, valeur: { nom, college: college || null, candidats } };
}

/** Dernier jour de l'élection (second tour s'il y en a un). */
export function dernierTour(e: Pick<Election, "first_round" | "second_round">): string {
  return e.second_round ?? e.first_round;
}

/** Jour AAAA-MM-JJ décalé de N jours. */
function decaler(jour: string, jours: number): string {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
}

/**
 * Élections montrées aux salariés : à venir, en cours, ou terminées depuis moins de
 * 30 jours ; la plus proche d'abord.
 */
export function electionsAffichees<T extends Pick<Election, "first_round" | "second_round">>(elections: readonly T[], aujourdhui: string): T[] {
  const limite = decaler(aujourdhui, -AFFICHAGE_APRES_JOURS);
  return elections.filter((e) => dernierTour(e) >= limite).sort((a, b) => a.first_round.localeCompare(b.first_round));
}

/** Prochaine élection pas encore terminée (accueil) ; null s'il n'y en a pas. */
export function prochaineElection<T extends Pick<Election, "first_round" | "second_round">>(elections: readonly T[], aujourdhui: string): T | null {
  return electionsAffichees(elections, aujourdhui).find((e) => dernierTour(e) >= aujourdhui) ?? null;
}

/** « mardi 10 mars 2027 » (date AAAA-MM-JJ, sans fuseau). */
export function dateLongue(jour: string): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(
    new Date(`${jour}T00:00:00Z`),
  );
}

/** « 10 mars 2027 » (date AAAA-MM-JJ, sans fuseau). */
export function dateCourte(jour: string): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${jour}T00:00:00Z`));
}

/** État d'une élection à une date : « à venir », « en cours » (entre les deux tours) ou « terminée ». */
export function etatElection(e: Pick<Election, "first_round" | "second_round">, aujourdhui: string): "a_venir" | "en_cours" | "terminee" {
  if (aujourdhui < e.first_round) return "a_venir";
  if (aujourdhui <= dernierTour(e)) return "en_cours";
  return "terminee";
}

/** Le fichier est-il un PDF ? (d'après ses premiers octets, pas son nom) */
export function estPdf(octets: Uint8Array): boolean {
  return octets.length >= 5 && String.fromCharCode(...octets.slice(0, 5)) === "%PDF-";
}

/** Chemin d'un document dans le bucket : dossier du CSE, nom aléatoire (même règle que la base). */
export function cheminDocument(orgId: string, nom: string): string {
  return `${orgId}/${nom}.pdf`;
}

/** Le document appartient-il bien au dossier de ce CSE ? */
export function documentDuCse(chemin: string | null, orgId: string): boolean {
  if (!chemin) return false;
  return new RegExp(`^${orgId}/[0-9a-f-]{36}\\.pdf$`).test(chemin);
}
