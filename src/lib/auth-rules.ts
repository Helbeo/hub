// Règles de la connexion, sans dépendance : testées seules (tests/unit/auth-rules.test.ts).

/** Chemin de la page qui affiche le bouton « Me connecter » (lien de l'e-mail). */
export const CONFIRM_PATH = "/auth/confirmer";
/** Cookie httpOnly court qui garde l'adresse entre l'étape 1 (e-mail) et l'étape 2 (code). */
export const LOGIN_EMAIL_COOKIE = "hub_connexion_email";
/** Durée de validité du lien et du code (otp_expiry de Supabase) : 15 minutes. */
export const OTP_TTL_SECONDS = 15 * 60;

/** Adresse e-mail normalisée (minuscules, sans espaces), ou null si invalide. */
export function normalizeEmail(value: unknown): string | null {
  const v = String(value ?? "").trim().toLowerCase();
  if (v.length < 3 || v.length > 254) return null;
  return /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/.test(v) ? v : null;
}

/** Code à 6 chiffres de l'e-mail (espaces tolérés à la saisie), ou null. */
export function normalizeOtpCode(value: unknown): string | null {
  const v = String(value ?? "").replace(/\s+/g, "");
  return /^\d{6}$/.test(v) ? v : null;
}

/** Jeton du lien de l'e-mail (token_hash), ou null s'il n'a pas le bon format. */
export function normalizeTokenHash(value: unknown): string | null {
  const v = String(value ?? "").trim();
  return /^[A-Za-z0-9_-]{16,200}$/.test(v) ? v : null;
}

/**
 * Adresse de retour du lien magique ({{ .RedirectTo }} du modèle d'e-mail).
 * Elle ne contient JAMAIS de paramètre ni d'ancre : le modèle y ajoute lui-même
 * « ?token_hash=…&type=email ». L'origine doit être « http(s)://hôte[:port] », sans chemin.
 * (T5 : le code d'invitation passera par un cookie httpOnly court, pas par cette adresse.)
 */
export function emailRedirectTo(origin: string): string {
  if (!/^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(origin)) {
    throw new Error(`Origine invalide pour le lien de connexion : ${origin}`);
  }
  return `${origin.toLowerCase()}${CONFIRM_PATH}`;
}

/** Couleur du CSE (branding.couleur) si c'est une couleur « #rrggbb », sinon null (aucune injection CSS). */
export function brandColor(branding: unknown): string | null {
  const c = branding && typeof branding === "object" ? (branding as Record<string, unknown>).couleur : null;
  return typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c) ? c.toLowerCase() : null;
}

/** Libellé du rôle sur la plateforme. */
export function roleLabel(role: string): string {
  return role === "admin" ? "admin" : "membre";
}

/** Hôte et environnement de la requête, pour construire un lien vers un CSE. */
export type OrgUrlInput = {
  subdomain: string;
  rootDomain?: string;
  protocol: "http:" | "https:";
  host: string;
  dev: boolean;
};

/**
 * Lien vers une page d'un CSE (chemin et paramètres donnés) :
 *  - hôte sous le domaine racine : https://<cse>.<domaine><chemin> (http en local) ;
 *  - ailleurs, en dev (préversion Vercel, sans sous-domaine) : <origine><chemin>?cse=<cse>&… ;
 *  - sinon (production hors domaine racine) : https://<cse>.<domaine><chemin>.
 */
export function orgUrl(input: OrgUrlInput & { path: string; params?: Record<string, string> }): string | null {
  const root = (input.rootDomain ?? "").trim().toLowerCase();
  const host = input.host.trim().toLowerCase();
  const query = (extra: Record<string, string>) => {
    const q = new URLSearchParams({ ...extra, ...(input.params ?? {}) }).toString();
    return q ? `?${q}` : "";
  };
  if (root && (host === root || host.endsWith(`.${root}`))) {
    return `${input.protocol}//${input.subdomain}.${root}${input.path}${query({})}`;
  }
  if (input.dev) return `${input.protocol}//${host}${input.path}${query({ cse: input.subdomain })}`;
  return root ? `https://${input.subdomain}.${root}${input.path}${query({})}` : null;
}

/** Lien vers la page de connexion d'un CSE (écran « Votre compte appartient au CSE X », invitations). */
export function orgLoginUrl(input: OrgUrlInput): string | null {
  return orgUrl({ ...input, path: "/connexion" });
}

/** « Votre compte appartient au CSE X » (sans doubler « CSE » si le nom commence déjà par ce mot). */
export function phraseAppartenance(nomCse: string): string {
  const nom = nomCse.trim();
  return /^cse\b/i.test(nom) ? `Votre compte appartient au ${nom}` : `Votre compte appartient au CSE ${nom}`;
}
