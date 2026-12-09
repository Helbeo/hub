// Petites annonces (migration 29) : règles pures (sans base ni Next.js), testées par
// tests/unit/annonces.test.ts. La base revérifie tout (annonces.save_listing…).

export const TITRE_MIN = 3;
export const TITRE_MAX = 100;
export const DESCRIPTION_MAX = 4000;
export const LIEU_MAX = 100;
export const CONTACT_MAX = 200;
export const LIEN_MAX = 500;
/** 100 000 € au plus, en centimes (même borne que la base). */
export const PRIX_MAX_CENTIMES = 10_000_000;
export const PHOTOS_MAX = 8;
/** Taille maximale d'une photo déposée (égale au bucket). */
export const PHOTO_MAX_OCTETS = 5 * 1024 * 1024;
/** Plus grand côté d'une photo réduite dans le navigateur avant l'envoi. */
export const PHOTO_COTE_MAX = 1600;
export const BUCKET_PHOTOS = "annonces-photos";

/** Nom de la vitrine d'un membre : toutes ses annonces, à partager. */
export const NOM_VITRINE = "vitrine";

export const CATEGORIES = {
  maison: "Maison et jardin",
  mode: "Mode",
  enfants: "Enfants",
  multimedia: "Multimédia",
  loisirs: "Loisirs et sport",
  vehicules: "Véhicules",
  autre: "Autre",
} as const;
export type Categorie = keyof typeof CATEGORIES;
export const estCategorie = (v: unknown): v is Categorie => typeof v === "string" && Object.hasOwn(CATEGORIES, v);

export const ETATS = { disponible: "Disponible", reserve: "Réservée", vendu: "Vendue" } as const;
export type Etat = keyof typeof ETATS;
export const estEtat = (v: unknown): v is Etat => typeof v === "string" && Object.hasOwn(ETATS, v);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const estUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

const texte = (v: unknown) => (typeof v === "string" ? v : "");
const nettoyer = (v: unknown) => texte(v).replace(/\r\n/g, "\n").trim();

// -----------------------------------------------------------------------------
// Prix
// -----------------------------------------------------------------------------

/**
 * Prix saisi en euros (« 120 », « 12,50 », « 1 200 € », « 0 ») → centimes ; vide → null
 * (prix non indiqué). Erreur si le texte n'est pas un prix.
 */
export function lirePrix(saisie: unknown): Resultat<number | null> {
  const brut = texte(saisie).replace(/[\s  €]/g, "").replace(/eur(os?)?$/i, "");
  if (brut === "") return { ok: true, valeur: null };
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(brut)) return { ok: false, erreur: "Indiquez le prix en euros (ex. : 25 ou 12,50)." };
  const [euros, decimales = ""] = brut.split(/[.,]/);
  const centimes = Number(euros) * 100 + Number(decimales.padEnd(2, "0"));
  if (centimes > PRIX_MAX_CENTIMES) return { ok: false, erreur: "Le prix doit être compris entre 0 et 100 000 €." };
  return { ok: true, valeur: centimes };
}

/** Centimes → texte du prix (« 120 € », « 12,50 € », « À donner », « Prix non indiqué »). */
export function formatPrix(centimes: number | null): string {
  if (centimes === null) return "Prix non indiqué";
  if (centimes === 0) return "À donner";
  const entier = centimes % 100 === 0;
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: entier ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(centimes / 100);
}

/** Centimes → valeur du champ « Prix » d'un formulaire (« 12,50 », « 120 », vide). */
export function prixPourChamp(centimes: number | null): string {
  if (centimes === null) return "";
  return centimes % 100 === 0 ? String(centimes / 100) : (centimes / 100).toFixed(2).replace(".", ",");
}

// -----------------------------------------------------------------------------
// Saisie d'une annonce
// -----------------------------------------------------------------------------

export type SaisieAnnonce = {
  titre: string;
  description: string | null;
  prixCentimes: number | null;
  categorie: Categorie;
  lieu: string | null;
  contact: string | null;
  lienOrigine: string | null;
  photos: string[];
};

/** Lien http(s) sans espace, 500 caractères au plus (même règle que la base) ; vide → null. */
export function lireLienOrigine(saisie: unknown): Resultat<string | null> {
  const lien = texte(saisie).trim();
  if (lien === "") return { ok: true, valeur: null };
  if (lien.length > LIEN_MAX || !/^https?:\/\/\S+$/i.test(lien)) {
    return { ok: false, erreur: "Lien de l'annonce d'origine invalide." };
  }
  try {
    new URL(lien);
  } catch {
    return { ok: false, erreur: "Lien de l'annonce d'origine invalide." };
  }
  return { ok: true, valeur: lien };
}

/** Champs du formulaire → saisie validée (mêmes règles que save_listing). */
export function validerAnnonce(champs: {
  titre: unknown;
  description: unknown;
  prix: unknown;
  categorie: unknown;
  lieu: unknown;
  contact: unknown;
  lien: unknown;
  photos: unknown;
}): Resultat<SaisieAnnonce> {
  const titre = nettoyer(champs.titre).replace(/\s+/g, " ");
  if (titre.length < TITRE_MIN || titre.length > TITRE_MAX) {
    return { ok: false, erreur: `Le titre doit faire entre ${TITRE_MIN} et ${TITRE_MAX} caractères.` };
  }
  const description = nettoyer(champs.description);
  if (description.length > DESCRIPTION_MAX) return { ok: false, erreur: "La description ne doit pas dépasser 4 000 caractères." };
  const prix = lirePrix(champs.prix);
  if (!prix.ok) return prix;
  const categorie = texte(champs.categorie) || "autre";
  if (!estCategorie(categorie)) return { ok: false, erreur: "Catégorie inconnue." };
  const lieu = nettoyer(champs.lieu);
  if (lieu.length > LIEU_MAX) return { ok: false, erreur: `Le lieu ne doit pas dépasser ${LIEU_MAX} caractères.` };
  const contact = nettoyer(champs.contact);
  if (contact.length > CONTACT_MAX) return { ok: false, erreur: `Le contact ne doit pas dépasser ${CONTACT_MAX} caractères.` };
  const lien = lireLienOrigine(champs.lien);
  if (!lien.ok) return lien;
  const photos = Array.isArray(champs.photos) ? champs.photos.filter((p): p is string => typeof p === "string" && p !== "") : [];
  if (photos.length > PHOTOS_MAX) return { ok: false, erreur: "Huit photos au plus." };
  return {
    ok: true,
    valeur: {
      titre,
      description: description || null,
      prixCentimes: prix.valeur,
      categorie,
      lieu: lieu || null,
      contact: contact || null,
      lienOrigine: lien.valeur,
      photos,
    },
  };
}

// -----------------------------------------------------------------------------
// Photos (bucket annonces-photos : <org_id>/<user_id>/<uuid>.<jpg|png|webp>)
// -----------------------------------------------------------------------------

/** Type réel d'une image d'après ses premiers octets (on ne croit pas le nom ni le type annoncé). */
export function typeImage(octets: Uint8Array): "jpg" | "png" | "webp" | null {
  const b = octets;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return "png";
  if (b.length >= 12 && String.fromCharCode(b[0], b[1], b[2], b[3]) === "RIFF" && String.fromCharCode(b[8], b[9], b[10], b[11]) === "WEBP") {
    return "webp";
  }
  return null;
}

export const TYPE_MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

/** Chemin d'une photo : dossier du CSE puis du membre, nom aléatoire (même règle que la base). */
export function cheminPhoto(orgId: string, userId: string, nom: string, type: keyof typeof TYPE_MIME): string {
  return `${orgId}/${userId}/${nom}.${type}`;
}

/** La photo est-elle bien dans le dossier de ce membre de ce CSE ? */
export function photoDuMembre(chemin: unknown, orgId: string, userId: string): chemin is string {
  if (typeof chemin !== "string" || !estUuid(orgId) || !estUuid(userId)) return false;
  const [org, user, fichier, ...reste] = chemin.split("/");
  return reste.length === 0 && org === orgId && user === userId && /^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(fichier ?? "") && estUuid(fichier.slice(0, 36));
}

/** La photo est-elle dans le dossier de ce CSE (n'importe quel membre) ? */
export function photoDuCse(chemin: unknown, orgId: string): chemin is string {
  if (typeof chemin !== "string") return false;
  const [, user] = chemin.split("/");
  return photoDuMembre(chemin, orgId, user ?? "");
}

// -----------------------------------------------------------------------------
// Lecture des fonctions de la base (list_listings, get_listing)
// -----------------------------------------------------------------------------

export type Annonce = {
  id: string;
  titre: string;
  description: string | null;
  prixCentimes: number | null;
  categorie: Categorie;
  lieu: string | null;
  contact: string | null;
  lienOrigine: string | null;
  photos: string[];
  etat: Etat;
  creeLe: string;
  vendeurId: string;
  vendeur: string | null;
  mienne: boolean;
};

export type Mur = {
  estAdmin: boolean;
  moi: string;
  vendeur: { id: string; nom: string } | null;
  annonces: Annonce[];
};

const chaineOuNull = (v: unknown) => (typeof v === "string" ? v : null);

/** Une annonce renvoyée par la base → objet typé ; null si la forme est inattendue. */
export function lireAnnonce(x: unknown): Annonce | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (!estUuid(o.id) || typeof o.title !== "string" || !estEtat(o.status) || !estUuid(o.seller_id)) return null;
  const prix = typeof o.price_cents === "number" && Number.isInteger(o.price_cents) ? o.price_cents : null;
  return {
    id: o.id,
    titre: o.title,
    description: chaineOuNull(o.description),
    prixCentimes: prix,
    categorie: estCategorie(o.category) ? o.category : "autre",
    lieu: chaineOuNull(o.location),
    contact: chaineOuNull(o.contact),
    lienOrigine: chaineOuNull(o.source_url),
    photos: Array.isArray(o.photos) ? o.photos.filter((p): p is string => typeof p === "string") : [],
    etat: o.status,
    creeLe: typeof o.created_at === "string" ? o.created_at : "",
    vendeurId: o.seller_id,
    vendeur: chaineOuNull(o.seller),
    mienne: o.mine === true,
  };
}

/** Réponse de list_listings → mur (ou vitrine) ; null si la forme est inattendue. */
export function lireMur(x: unknown): Mur | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (!Array.isArray(o.listings) || !estUuid(o.me)) return null;
  const annonces = o.listings.map(lireAnnonce);
  if (annonces.some((a) => a === null)) return null;
  const v = o.seller as Record<string, unknown> | null | undefined;
  return {
    estAdmin: o.is_admin === true,
    moi: o.me,
    vendeur: v && estUuid(v.id) ? { id: v.id, nom: typeof v.name === "string" ? v.name : "" } : null,
    annonces: annonces as Annonce[],
  };
}

/** Vitrine : annonces en vente (disponibles puis réservées) et annonces vendues. */
export function trierVitrine(annonces: readonly Annonce[]): { enVente: Annonce[]; vendues: Annonce[] } {
  return {
    enVente: annonces.filter((a) => a.etat !== "vendu"),
    vendues: annonces.filter((a) => a.etat === "vendu"),
  };
}

/** Annonces du mur filtrées par catégorie (null : toutes). */
export function filtrerParCategorie(annonces: readonly Annonce[], categorie: Categorie | null): Annonce[] {
  return categorie ? annonces.filter((a) => a.categorie === categorie) : [...annonces];
}

/** « La vitrine de Marie » / « Ma vitrine ». */
export function titreVitrine(nom: string, moi: boolean): string {
  return moi ? "Ma vitrine" : `La vitrine de ${nom || "ce collègue"}`;
}

/** Message d'erreur de la base à montrer (règles métier) ; sinon un message générique. */
export function messageErreur(erreur: { code?: string; message?: string } | null | undefined): string {
  if (erreur && (erreur.code === "P0001" || erreur.code === "42501") && erreur.message) return erreur.message;
  return "Action impossible pour le moment. Réessayez.";
}
