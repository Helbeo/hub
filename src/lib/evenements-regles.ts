// Événements du CSE (migration 20) : règles pures (sans base ni Next.js), testées par
// tests/unit/evenements.test.ts. La base revérifie tout (save_event, set_registration).

export const FUSEAU = "Europe/Paris";
export const TITRE_MAX = 120;
export const LIEU_MAX = 200;
export const DESCRIPTION_MAX = 2000;
/** Taille maximale d'une image envoyée (après réduction dans le navigateur). Égale au bucket. */
export const IMAGE_MAX_OCTETS = 3 * 1024 * 1024;
/** Plus grand côté d'une image réduite dans le navigateur avant l'envoi. */
export const IMAGE_COTE_MAX = 1600;
export const BUCKET_IMAGES = "event-images";

export type SaisieEvenement = {
  titre: string;
  date: string; // AAAA-MM-JJ (heure de Paris)
  heure: string; // HH:MM
  lieu: string;
  description: string | null;
  inscriptions: boolean;
};

type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

const texte = (v: unknown) => (typeof v === "string" ? v : "");
const nettoyer = (v: unknown) => texte(v).replace(/\r\n/g, "\n").trim();

/** Champs du formulaire de l'admin → saisie validée (mêmes règles que save_event). */
export function validerEvenement(champs: {
  titre: unknown;
  date: unknown;
  heure: unknown;
  lieu: unknown;
  description: unknown;
  inscriptions: unknown;
}): Resultat<SaisieEvenement> {
  const titre = nettoyer(champs.titre);
  const lieu = nettoyer(champs.lieu);
  const description = nettoyer(champs.description);
  const date = texte(champs.date).trim();
  const heure = texte(champs.heure).trim();
  if (!titre) return { ok: false, erreur: "Donnez un titre à l'événement." };
  if (titre.length > TITRE_MAX) return { ok: false, erreur: `Le titre ne doit pas dépasser ${TITRE_MAX} caractères.` };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(heure)) {
    return { ok: false, erreur: "Indiquez la date et l'heure de l'événement." };
  }
  if (!lieu) return { ok: false, erreur: "Indiquez le lieu de l'événement." };
  if (lieu.length > LIEU_MAX) return { ok: false, erreur: `Le lieu ne doit pas dépasser ${LIEU_MAX} caractères.` };
  if (description.length > DESCRIPTION_MAX) {
    return { ok: false, erreur: `La description ne doit pas dépasser ${DESCRIPTION_MAX} caractères.` };
  }
  const inscriptions = champs.inscriptions === "on" || champs.inscriptions === "true" || champs.inscriptions === true;
  return { ok: true, valeur: { titre, date, heure, lieu, description: description || null, inscriptions } };
}

/** Type réel d'une image d'après ses premiers octets (on ne croit pas le nom ni le type annoncé). */
export function typeImage(octets: Uint8Array): "jpg" | "png" | "webp" | null {
  const b = octets;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return "png";
  if (
    b.length >= 12 &&
    String.fromCharCode(b[0], b[1], b[2], b[3]) === "RIFF" &&
    String.fromCharCode(b[8], b[9], b[10], b[11]) === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export const TYPE_MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

/** Chemin d'une image dans le bucket : dossier du CSE, nom aléatoire (même règle que la base). */
export function cheminImage(orgId: string, nom: string, type: keyof typeof TYPE_MIME): string {
  return `${orgId}/${nom}.${type}`;
}

/** L'image appartient-elle bien au dossier de ce CSE ? */
export function imageDuCse(chemin: string | null, orgId: string): boolean {
  if (!chemin) return false;
  return new RegExp(`^${orgId}/[0-9a-f-]{36}\\.(jpg|png|webp)$`).test(chemin);
}

/** Date et heure de Paris d'un instant, pour pré-remplir le formulaire. */
export function dateHeureParis(iso: string): { date: string; heure: string } {
  const parties = Object.fromEntries(
    new Intl.DateTimeFormat("fr-FR", {
      timeZone: FUSEAU,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parties.year}-${parties.month}-${parties.day}`, heure: `${parties.hour}:${parties.minute}` };
}

/** « samedi 20 décembre 2026 à 19 h 30 » (heure de Paris). */
export function dateEvenement(iso: string): string {
  const d = new Date(iso);
  const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
  const { heure } = dateHeureParis(iso);
  const [h, m] = heure.split(":");
  return `${jour} à ${Number(h)} h ${m}`;
}

/** Pastille de date de la carte : jour et mois abrégé (« 20 », « déc. »). */
export function pastilleDate(iso: string): { jour: string; mois: string } {
  const d = new Date(iso);
  return {
    jour: new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, day: "numeric" }).format(d),
    mois: new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, month: "short" }).format(d),
  };
}

/** Nombre d'inscrits en toutes lettres. */
export function phraseInscrits(n: number): string {
  return n === 0 ? "Aucun inscrit" : `${n} inscrit${n > 1 ? "s" : ""}`;
}
