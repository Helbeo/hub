// Rubrique « Vos élus » (migration 29) : règles pures (sans base ni Next.js), testées par
// tests/unit/elus.test.ts. La base revérifie tout (elus.save_representative,
// elus.save_commission, elus.save_contact).

export const NOM_MAX = 80;
export const FONCTION_MAX = 80;
export const COLLEGE_MAX = 60;
export const SYNDICAT_MAX = 60;
export const POSTE_MAX = 80;
export const COMMISSION_NOM_MAX = 80;
export const COMMISSION_DESCRIPTION_MAX = 1000;
export const COMMISSION_MEMBRES_MAX = 50;
export const LIEU_MAX = 120;
export const PERMANENCES_MAX = 300;
/** Bucket privé des photos (migration 29), un dossier par CSE. */
export const BUCKET_PHOTOS = "elus-photos";

/** Mandats, dans l'ordre de la page (mêmes codes que la contrainte de la base). */
export const MANDATS = [
  { code: "titulaire", libelle: "Titulaires", singulier: "Titulaire" },
  { code: "suppleant", libelle: "Suppléants", singulier: "Suppléant" },
  { code: "representant_syndical", libelle: "Représentants syndicaux", singulier: "Représentant syndical" },
] as const;
export type CodeMandat = (typeof MANDATS)[number]["code"];

export function estMandat(v: unknown): v is CodeMandat {
  return MANDATS.some((m) => m.code === v);
}

export function libelleMandat(code: string): string {
  return MANDATS.find((m) => m.code === code)?.singulier ?? "Élu";
}

/** Élu tel que lu dans elus.representatives. */
export type Elu = {
  id: string;
  full_name: string;
  mandate: CodeMandat;
  office: string | null;
  college: string | null;
  union_name: string | null;
  job_title: string | null;
  email: string | null;
  phone: string | null;
  photo_path: string | null;
};

/** Commission avec ses membres (identifiants d'élus) et son président. */
export type Commission = {
  id: string;
  name: string;
  description: string | null;
  membres: string[];
  president: string | null;
};

/** Contact général du CSE (elus.contacts). */
export type ContactCse = {
  email: string | null;
  phone: string | null;
  location: string | null;
  office_hours: string | null;
};

type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

const texte = (v: unknown) => (typeof v === "string" ? v : "");
const ligne = (v: unknown) => texte(v).trim();
const zone = (v: unknown) => texte(v).replace(/\r\n/g, "\n").trim();
const telephone = (v: unknown) => texte(v).trim().replace(/\s+/g, " ");

/** Mêmes règles que la base. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TEL_RE = /^\+?[0-9][0-9 .]{5,24}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SaisieElu = {
  nom: string;
  mandat: CodeMandat;
  fonction: string | null;
  college: string | null;
  syndicat: string | null;
  poste: string | null;
  email: string | null;
  telephone: string | null;
};

/** Champs du formulaire de l'admin → saisie validée (mêmes règles que save_representative). */
export function validerElu(champs: {
  nom: unknown;
  mandat: unknown;
  fonction: unknown;
  college: unknown;
  syndicat: unknown;
  poste: unknown;
  email: unknown;
  telephone: unknown;
}): Resultat<SaisieElu> {
  const nom = ligne(champs.nom);
  const fonction = ligne(champs.fonction);
  const college = ligne(champs.college);
  const syndicat = ligne(champs.syndicat);
  const poste = ligne(champs.poste);
  const email = ligne(champs.email).toLowerCase();
  const tel = telephone(champs.telephone);
  if (!nom) return { ok: false, erreur: "Indiquez le nom de l'élu." };
  if (nom.length > NOM_MAX) return { ok: false, erreur: `Le nom ne doit pas dépasser ${NOM_MAX} caractères.` };
  if (!estMandat(champs.mandat)) return { ok: false, erreur: "Choisissez le mandat." };
  if (fonction.length > FONCTION_MAX) return { ok: false, erreur: `La fonction ne doit pas dépasser ${FONCTION_MAX} caractères.` };
  if (college.length > COLLEGE_MAX) return { ok: false, erreur: `Le collège ne doit pas dépasser ${COLLEGE_MAX} caractères.` };
  if (syndicat.length > SYNDICAT_MAX) return { ok: false, erreur: `Le syndicat ou la liste ne doit pas dépasser ${SYNDICAT_MAX} caractères.` };
  if (poste.length > POSTE_MAX) return { ok: false, erreur: `Le poste ou service ne doit pas dépasser ${POSTE_MAX} caractères.` };
  if (email && (email.length > 254 || !EMAIL_RE.test(email))) return { ok: false, erreur: "Adresse e-mail invalide." };
  if (tel && !TEL_RE.test(tel)) return { ok: false, erreur: "Numéro de téléphone invalide." };
  return {
    ok: true,
    valeur: {
      nom,
      mandat: champs.mandat,
      fonction: fonction || null,
      college: college || null,
      syndicat: syndicat || null,
      poste: poste || null,
      email: email || null,
      telephone: tel || null,
    },
  };
}

export type SaisieCommission = { nom: string; description: string | null; membres: string[]; president: string | null };

/** Formulaire d'une commission → saisie validée (mêmes règles que save_commission). */
export function validerCommission(champs: { nom: unknown; description: unknown; membres: unknown[]; president: unknown }): Resultat<SaisieCommission> {
  const nom = ligne(champs.nom);
  const description = zone(champs.description);
  const membres = [...new Set(champs.membres.filter((m): m is string => typeof m === "string" && UUID_RE.test(m)))];
  const presidentBrut = ligne(champs.president);
  const president = presidentBrut && UUID_RE.test(presidentBrut) ? presidentBrut : null;
  if (!nom) return { ok: false, erreur: "Donnez un nom à la commission." };
  if (nom.length > COMMISSION_NOM_MAX) return { ok: false, erreur: `Le nom ne doit pas dépasser ${COMMISSION_NOM_MAX} caractères.` };
  if (description.length > COMMISSION_DESCRIPTION_MAX) {
    return { ok: false, erreur: `La description ne doit pas dépasser ${COMMISSION_DESCRIPTION_MAX} caractères.` };
  }
  if (membres.length > COMMISSION_MEMBRES_MAX) return { ok: false, erreur: `Une commission compte au plus ${COMMISSION_MEMBRES_MAX} membres.` };
  if (president && !membres.includes(president)) return { ok: false, erreur: "Le président doit être membre de la commission." };
  return { ok: true, valeur: { nom, description: description || null, membres, president } };
}

/** Formulaire « Contacter le CSE » → saisie validée (mêmes règles que save_contact). */
export function validerContact(champs: { email: unknown; telephone: unknown; lieu: unknown; permanences: unknown }): Resultat<ContactCse> {
  const email = ligne(champs.email).toLowerCase();
  const tel = telephone(champs.telephone);
  const lieu = ligne(champs.lieu);
  const permanences = zone(champs.permanences);
  if (email && (email.length > 254 || !EMAIL_RE.test(email))) return { ok: false, erreur: "Adresse e-mail invalide." };
  if (tel && !TEL_RE.test(tel)) return { ok: false, erreur: "Numéro de téléphone invalide." };
  if (lieu.length > LIEU_MAX) return { ok: false, erreur: `Le lieu ne doit pas dépasser ${LIEU_MAX} caractères.` };
  if (permanences.length > PERMANENCES_MAX) return { ok: false, erreur: `Les permanences ne doivent pas dépasser ${PERMANENCES_MAX} caractères.` };
  return { ok: true, valeur: { email: email || null, phone: tel || null, location: lieu || null, office_hours: permanences || null } };
}

/** Lien « mailto: » sûr (adresse valide, sans paramètre) ; null sinon. */
export function lienEmail(email: string | null | undefined): string | null {
  return email && email.length <= 254 && EMAIL_RE.test(email) && !/[?&#]/.test(email) ? `mailto:${email}` : null;
}

/** Lien « tel: » (chiffres et + seulement) ; null si le numéro n'est pas valide. */
export function lienTelephone(tel: string | null | undefined): string | null {
  return tel && TEL_RE.test(tel) ? `tel:${tel.replace(/[ .]/g, "")}` : null;
}

/** Initiales pour l'avatar sans photo : « Chloé Durand » → « CD », « Madonna » → « M ». */
export function initiales(nom: string): string {
  const mots = nom.trim().split(/[\s-]+/).filter(Boolean);
  if (mots.length === 0) return "?";
  const lettres = mots.length === 1 ? [mots[0]] : [mots[0], mots[mots.length - 1]];
  return lettres.map((m) => Array.from(m)[0]!.toLocaleUpperCase("fr-FR")).join("");
}

const collateur = new Intl.Collator("fr-FR", { sensitivity: "base" });

/** Ordre du trombinoscope : élus qui ont une fonction d'abord (Secrétaire…), puis par nom. */
export function trierElus<T extends Pick<Elu, "full_name" | "office">>(elus: readonly T[]): T[] {
  return [...elus].sort((a, b) => Number(b.office !== null) - Number(a.office !== null) || collateur.compare(a.full_name, b.full_name));
}

/** Élus groupés par mandat, dans l'ordre des mandats ; mandats vides omis. */
export function parMandat<T extends Pick<Elu, "full_name" | "office" | "mandate">>(elus: readonly T[]) {
  return MANDATS.map((m) => ({ ...m, elus: trierElus(elus.filter((e) => e.mandate === m.code)) })).filter((g) => g.elus.length > 0);
}

/** Commissions par nom. */
export function trierCommissions<T extends Pick<Commission, "name">>(commissions: readonly T[]): T[] {
  return [...commissions].sort((a, b) => collateur.compare(a.name, b.name));
}

/** Chemin d'une photo dans le bucket : dossier du CSE, nom aléatoire (même règle que la base). */
export function photoDuCse(chemin: string | null, orgId: string): boolean {
  if (!chemin) return false;
  return new RegExp(`^${orgId}/[0-9a-f-]{36}\\.(jpg|png|webp)$`).test(chemin);
}
