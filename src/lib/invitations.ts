// Règles de l'administration des invitations (T5c), sans dépendance à Next ni à
// Supabase : testées seules (tests/unit/invitations.test.ts).

import { FUSEAU } from "./commun-regles.ts";

/** Expiration proposée par défaut : dans 30 jours. */
export const EXPIRATION_PAR_DEFAUT_JOURS = 30;
/** Expiration la plus lointaine permise par l'application (la base, elle, accepte un an : T5a). */
export const EXPIRATION_MAX_JOURS = 90;
/** Fuseau des dates d'expiration : valables jusqu'à 23 h 59 heure de Paris (comme Kollex). */

/** Invitation telle que lue sous RLS. */
export type InvitationLue = {
  id: string;
  email: string | null;
  code: string | null;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  created_at: string;
  /** 1 = usage unique (T5c) ; plus = code collectif (T5d). */
  max_uses?: number;
};

export type StatutInvitation = "active" | "utilisee" | "complet" | "expiree" | "revoquee";

/**
 * Statut : révoquée, sinon utilisée (usage unique), sinon complet (toutes les places
 * prises), sinon expirée (à l'instant donné), sinon active.
 */
export function statutInvitation(
  i: Pick<InvitationLue, "expires_at" | "used_at" | "revoked_at" | "max_uses">,
  maintenant: Date,
  utilisations = 0,
): StatutInvitation {
  if (i.revoked_at) return "revoquee";
  if (i.used_at) return "utilisee";
  if ((i.max_uses ?? 1) > 1 && utilisations >= (i.max_uses ?? 1)) return "complet";
  if (new Date(i.expires_at).getTime() <= maintenant.getTime()) return "expiree";
  return "active";
}

export type TypeInvitation = "nominative" | "code" | "collectif";

/** Nominative (réservée à une adresse), code individuel, ou code collectif (affiché). */
export function typeInvitation(i: Pick<InvitationLue, "email" | "max_uses">): TypeInvitation {
  if (i.email) return "nominative";
  return (i.max_uses ?? 1) > 1 ? "collectif" : "code";
}

/** Code collectif : places proposées par défaut, et bornes (la base accepte 1 à 2000). */
export const PLACES_PAR_DEFAUT = 200;
export const PLACES_MIN_COLLECTIF = 2;
export const PLACES_MAX = 2000;

/** Risque d'un code affiché, rappelé dans le formulaire (décision 5 de Lucas, T5d). */
export const AVERTISSEMENT_COLLECTIF =
  "Toute personne qui voit ce code pourra rejoindre votre CSE. Limitez le nombre d'utilisations et la durée, et surveillez la liste des membres qui l'ont utilisé.";

/** Nombre maximal d'utilisations d'un code collectif saisi (entier de 2 à 2000), ou message d'erreur. */
export function validerPlaces(valeur: unknown): { ok: true; places: number } | { ok: false; erreur: string } {
  const v = String(valeur ?? "").trim();
  const n = /^\d{1,4}$/.test(v) ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < PLACES_MIN_COLLECTIF || n > PLACES_MAX) {
    return { ok: false, erreur: `Nombre d'utilisations invalide : entre ${PLACES_MIN_COLLECTIF} et ${PLACES_MAX}.` };
  }
  return { ok: true, places: n };
}

/** « 37 / 200 utilisations ». */
export function compteurUtilisations(utilisations: number, max: number): string {
  return `${utilisations} / ${max} utilisation${max > 1 ? "s" : ""}`;
}

/** Code affiché : en clair si l'invitation est active ; sinon les 4 premiers caractères (« DEMB-… »). */
export function codeAffiche(code: string | null, statut: StatutInvitation): string {
  if (!code) return "";
  return statut === "active" ? code : `${code.slice(0, 4)}-…`;
}

/** Date du jour à Paris, au format AAAA-MM-JJ. */
export function aujourdhuiParis(maintenant: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit" }).format(maintenant);
}

/** Date AAAA-MM-JJ décalée d'un nombre de jours (calendrier, sans heure). */
export function ajouterJours(date: string, jours: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
}

/** Bornes du champ « Expire le » : aujourd'hui, défaut (+30 jours), maximum (+90 jours). */
export function bornesExpiration(maintenant: Date) {
  const jour = aujourdhuiParis(maintenant);
  return { min: jour, defaut: ajouterJours(jour, EXPIRATION_PAR_DEFAUT_JOURS), max: ajouterJours(jour, EXPIRATION_MAX_JOURS) };
}

export const MESSAGES_EXPIRATION = {
  format: "Date d'expiration invalide.",
  passee: "La date d'expiration doit être aujourd'hui ou plus tard.",
  tropLoin: `Une invitation ne peut pas durer plus de ${EXPIRATION_MAX_JOURS} jours.`,
} as const;

/**
 * Date saisie (AAAA-MM-JJ) → valeur pour create_invitation (fin de journée, heure de Paris),
 * ou message d'erreur. Entre aujourd'hui et aujourd'hui + 90 jours, bornes comprises.
 */
export function validerExpiration(valeur: unknown, maintenant: Date): { ok: true; expiresAt: string } | { ok: false; erreur: string } {
  const v = String(valeur ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || ajouterJours(v, 0) !== v) return { ok: false, erreur: MESSAGES_EXPIRATION.format };
  const { min, max } = bornesExpiration(maintenant);
  if (v < min) return { ok: false, erreur: MESSAGES_EXPIRATION.passee };
  if (v > max) return { ok: false, erreur: MESSAGES_EXPIRATION.tropLoin };
  return { ok: true, expiresAt: `${v} 23:59:59 ${FUSEAU}` };
}

/** Adresse facultative : vide → null (invitation par code) ; la base la valide et la normalise. */
export function emailFacultatif(valeur: unknown): string | null {
  const v = String(valeur ?? "").trim();
  return v ? v : null;
}

/** Date lisible, heure de Paris (« 4 déc. 2026 »). */
export function dateCourte(iso: string): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}

/** Domaines d'adresse autorisés à rejoindre sans invitation, en phrase. */
export function phraseDomaines(domaines: readonly string[] | null | undefined): string {
  const liste = (domaines ?? []).filter(Boolean);
  if (liste.length === 0) return "Aucun domaine : seules les invitations permettent de rejoindre.";
  const noms = liste.map((d) => `@${d}`);
  const texte = noms.length === 1 ? noms[0] : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`;
  return `Les adresses ${texte} peuvent rejoindre sans invitation.`;
}

/** Erreur de create_invitation / revoke_invitation : message métier de la base, sinon message générique. */
export function messageErreurBase(erreur: { code?: string; message?: string } | null | undefined): string {
  if (erreur && (erreur.code === "P0001" || erreur.code === "42501") && erreur.message) return erreur.message;
  return "Action impossible pour le moment. Réessayez.";
}

/** Date en toutes lettres, heure de Paris (« 3 janvier 2027 »). */
export function dateLongue(iso: string): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
}
