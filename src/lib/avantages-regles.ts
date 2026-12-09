// Brique « Mes avantages » (migration 26) : règles pures (sans base ni Next.js), testées par
// tests/unit/avantages.test.ts. La base revérifie tout (avantages.save_offer).

export const FUSEAU = "Europe/Paris";
export const TITRE_MAX = 120;
export const DESCRIPTION_MAX = 2000;
export const CODE_MAX = 60;
export const LIEN_MAX = 500;
/** Nombre d'avantages montrés sur l'accueil (les plus récents) ; la page /avantages les montre tous. */
export const AVANTAGES_ACCUEIL = 3;

/** Catégories, dans l'ordre de la page (mêmes codes que la contrainte de la base). */
export const CATEGORIES = [
  { code: "reduction", libelle: "Réductions", singulier: "Réduction" },
  { code: "billetterie", libelle: "Billetterie", singulier: "Billetterie" },
  { code: "loisirs", libelle: "Loisirs et voyages", singulier: "Loisirs" },
  { code: "bon_plan", libelle: "Bons plans", singulier: "Bon plan" },
] as const;
export type CodeCategorie = (typeof CATEGORIES)[number]["code"];

export function estCategorie(v: unknown): v is CodeCategorie {
  return CATEGORIES.some((c) => c.code === v);
}

export function libelleCategorie(code: string): string {
  return CATEGORIES.find((c) => c.code === code)?.singulier ?? "Avantage";
}

/** Avantage tel que lu dans avantages.offers. */
export type Avantage = {
  id: string;
  title: string;
  category: CodeCategorie;
  description: string | null;
  promo_code: string | null;
  url: string | null;
  valid_until: string | null; // AAAA-MM-JJ, dernier jour inclus
  created_at: string;
};

export type SaisieAvantage = {
  titre: string;
  categorie: CodeCategorie;
  description: string | null;
  code: string | null;
  lien: string | null;
  finLe: string | null;
};

type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

const texte = (v: unknown) => (typeof v === "string" ? v : "");
const nettoyer = (v: unknown) => texte(v).replace(/\r\n/g, "\n").trim();

/** Même règle que la base : https, un nom d'hôte avec un point, aucun espace. */
const LIEN_RE = /^https:\/\/[^\s/?#]+\.[^\s]*$/;

/** Lien sûr à mettre dans un href (https seulement) ; null sinon. */
export function lienSur(url: string | null | undefined): string | null {
  return url && url.length <= LIEN_MAX && LIEN_RE.test(url) ? url : null;
}

/** Champs du formulaire de l'admin → saisie validée (mêmes règles que save_offer). */
export function validerAvantage(champs: {
  titre: unknown;
  categorie: unknown;
  description: unknown;
  code: unknown;
  lien: unknown;
  finLe: unknown;
}): Resultat<SaisieAvantage> {
  const titre = nettoyer(champs.titre);
  const description = nettoyer(champs.description);
  const code = nettoyer(champs.code);
  const lien = nettoyer(champs.lien);
  const finLe = texte(champs.finLe).trim();
  if (!titre) return { ok: false, erreur: "Donnez un titre à l'avantage." };
  if (titre.length > TITRE_MAX) return { ok: false, erreur: `Le titre ne doit pas dépasser ${TITRE_MAX} caractères.` };
  if (!estCategorie(champs.categorie)) return { ok: false, erreur: "Choisissez une catégorie." };
  if (description.length > DESCRIPTION_MAX) {
    return { ok: false, erreur: `La description ne doit pas dépasser ${DESCRIPTION_MAX} caractères.` };
  }
  if (code.length > CODE_MAX) return { ok: false, erreur: `Le code promo ne doit pas dépasser ${CODE_MAX} caractères.` };
  if (lien && !lienSur(lien)) return { ok: false, erreur: "Le lien doit être une adresse complète commençant par https://" };
  if (finLe && (!/^\d{4}-\d{2}-\d{2}$/.test(finLe) || Number.isNaN(Date.parse(`${finLe}T00:00:00Z`)))) {
    return { ok: false, erreur: "Date de fin invalide." };
  }
  return {
    ok: true,
    valeur: { titre, categorie: champs.categorie, description: description || null, code: code || null, lien: lien || null, finLe: finLe || null },
  };
}

/** Avantage encore valable le jour donné (AAAA-MM-JJ, heure de Paris) : sans fin, ou fin à ce jour ou après. */
export function estValable(a: Pick<Avantage, "valid_until">, aujourdhui: string): boolean {
  return a.valid_until === null || a.valid_until >= aujourdhui;
}

/** Avantages groupés par catégorie, dans l'ordre des catégories ; catégories vides omises. */
export function parCategorie<T extends Pick<Avantage, "category">>(avantages: readonly T[]) {
  return CATEGORIES.map((c) => ({ ...c, avantages: avantages.filter((a) => a.category === c.code) })).filter((g) => g.avantages.length > 0);
}

/** « Jusqu'au 31 décembre 2026 » ; null sans date de fin. */
export function phraseFin(validUntil: string | null): string | null {
  if (!validUntil) return null;
  const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(
    new Date(`${validUntil}T00:00:00Z`),
  );
  return `Jusqu'au ${jour}`;
}

/** Nom du site d'un lien, pour le bouton (« sport.example.fr ») ; null si le lien n'est pas sûr. */
export function siteDuLien(url: string | null): string | null {
  const sur = lienSur(url);
  if (!sur) return null;
  try {
    return new URL(sur).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}
