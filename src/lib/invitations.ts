// Règles de l'administration des invitations (T5c), sans dépendance à Next ni à
// Supabase : testées seules (tests/unit/invitations.test.ts).

/** Expiration proposée par défaut : dans 30 jours. */
export const EXPIRATION_PAR_DEFAUT_JOURS = 30;
/** Expiration la plus lointaine permise par l'application (la base, elle, accepte un an : T5a). */
export const EXPIRATION_MAX_JOURS = 90;
/** Fuseau des dates d'expiration : valables jusqu'à 23 h 59 heure de Paris (comme Kollex). */
export const FUSEAU = "Europe/Paris";

/** Invitation telle que lue sous RLS. */
export type InvitationLue = {
  id: string;
  email: string | null;
  code: string | null;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

export type StatutInvitation = "active" | "utilisee" | "expiree" | "revoquee";

/** Statut : révoquée, sinon utilisée, sinon expirée (à l'instant donné), sinon active. */
export function statutInvitation(i: Pick<InvitationLue, "expires_at" | "used_at" | "revoked_at">, maintenant: Date): StatutInvitation {
  if (i.revoked_at) return "revoquee";
  if (i.used_at) return "utilisee";
  if (new Date(i.expires_at).getTime() <= maintenant.getTime()) return "expiree";
  return "active";
}

/** Nominative (réservée à une adresse) ou code (quiconque a le lien). */
export function typeInvitation(i: Pick<InvitationLue, "email">): "nominative" | "code" {
  return i.email ? "nominative" : "code";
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
