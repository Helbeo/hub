// Règles de l'adhésion à un CSE (T5b), sans dépendance à Next ni à Supabase :
// testées seules (tests/unit/adhesion.test.ts).
import { createHmac } from "node:crypto";
import { motsClient, type Mots } from "./clients-regles.ts";

/** Cookie httpOnly qui garde le code d'invitation entre /rejoindre et /bienvenue. */
export const INVITATION_COOKIE = "hub_invitation";
/** Durée de vie du cookie d'invitation : 30 minutes. */
export const INVITATION_TTL_SECONDS = 30 * 60;
/** Au-delà de ce nombre d'essais par heure (même IP, même CSE), aucun e-mail n'est envoyé. */
export const JOIN_ATTEMPT_LIMIT = 20;
/** Temps de réponse minimal de l'étape 1 : le délai ne trahit pas le chemin suivi. */
export const MIN_RESPONSE_MS = 1_500;
/** Longueur minimale de JOIN_ATTEMPT_SECRET (contrôlée au build en production). */
export const JOIN_SECRET_MIN_LENGTH = 32;

// Alphabet des codes générés par la base (platform_private.new_invitation_code) :
// sans 0/O ni 1/I/L.
const CODE_RE = /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/;

/** Code d'invitation normalisé (majuscules, sans espaces), ou null s'il n'a pas le bon format. */
export function normalizeInvitationCode(value: unknown): string | null {
  const v = String(value ?? "").replace(/\s+/g, "").toUpperCase();
  return CODE_RE.test(v) ? v : null;
}

/**
 * IP du visiteur : 1re valeur de x-forwarded-for, sinon x-real-ip, sinon « inconnue ».
 * Sur Vercel, ces en-têtes sont écrits par Vercel (le visiteur ne peut pas les fausser).
 */
export function clientIp(get: (name: string) => string | null | undefined): string {
  const xff = (get("x-forwarded-for") ?? "").split(",")[0].trim();
  if (xff) return xff;
  const real = (get("x-real-ip") ?? "").trim();
  return real || "inconnue";
}

/** Empreinte de l'IP : HMAC-SHA256(IP, clé secrète), 64 caractères hexadécimaux. L'IP n'est jamais gardée. */
export function ipFingerprint(ip: string, secret: string): string {
  if (!secret) throw new Error("Clé d'empreinte absente.");
  return createHmac("sha256", secret).update(ip).digest("hex");
}

/**
 * Codes de connexion (6 chiffres) et liens faux (audit du 13/12/2026) : Supabase ne voit que
 * l'IP du serveur, sa limite est partagée par tous. Le serveur compte donc lui-même les
 * échecs de l'heure, par IP et par adresse e-mail, et refuse un nouvel essai au-delà, sans
 * interroger Supabase.
 */
export const CODE_ECHECS_PAR_IP = 20;
export const CODE_ECHECS_PAR_EMAIL = 5;

/** Empreintes des compteurs d'échecs (préfixes distincts des essais de l'étape 1). */
export function empreintesEchecsCode(ip: string, email: string | null, secret: string): { ip: string; email: string | null } {
  return { ip: ipFingerprint(`code-ip:${ip}`, secret), email: email ? ipFingerprint(`code-email:${email}`, secret) : null };
}

/** Vrai si un nouvel essai de code ou de lien est permis (échecs de l'heure sous les deux seuils). */
export function essaiCodePermis(echecs: { ip: number; email: number | null }): boolean {
  return echecs.ip < CODE_ECHECS_PAR_IP && (echecs.email === null || echecs.email < CODE_ECHECS_PAR_EMAIL);
}

/**
 * Étape 1 de /connexion : faut-il envoyer l'e-mail, et créer le compte d'abord ?
 *  - essais au-delà de la limite (ou inconnus) → rien ;
 *  - adresse qui a sa place sur CE CSE (can_join : membre de ce CSE, invitation en cours,
 *    domaine autorisé) → créer le compte s'il n'existe pas, puis envoyer ;
 *  - sinon (adresse inconnue, membre d'un AUTRE CSE, membre retiré…) → rien (T6d).
 *    Même chemin pour tous les refus : rien ne trahit qu'une adresse existe sur la plateforme.
 */
export function decideEnvoi(input: { essais: number | null; peutRejoindre: boolean }): { envoyer: boolean; creerCompte: boolean } {
  const envoyer = input.essais !== null && input.essais <= JOIN_ATTEMPT_LIMIT && input.peutRejoindre;
  return { envoyer, creerCompte: envoyer };
}

/** Nom affiché proposé : même règle que platform.join_org (« marie.dupont » → « Marie Dupont »). */
export function defaultDisplayName(email: string): string {
  const local = email.split("@")[0] ?? "";
  // initcap de Postgres : majuscule au début de chaque mot ; un mot est une suite de
  // lettres, chiffres et apostrophes (« o'brien » → « O'brien », « jean-luc » → « Jean-Luc »).
  const initcap = local
    .replace(/[._]/g, " ")
    .toLowerCase()
    .replace(/(^|[^\p{L}\p{N}'])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase());
  const nom = [...initcap].slice(0, 60).join("").replace(/\p{Cc}/gu, "").trim();
  return nom || "Membre";
}

/** Nom affiché saisi, débarrassé des espaces aux extrémités (la base le valide). */
export function normalizeDisplayName(value: unknown): string {
  return String(value ?? "").trim();
}

/** Clé d'erreur (affichée sur /connexion) d'après la réponse ou l'erreur de join_org. */
export type ErreurAdhesion = "adhesion-code" | "adhesion-refusee" | "adhesion-essais" | "adhesion-erreur";

const MESSAGES_JOIN_ORG: Record<string, ErreurAdhesion> = {
  "Votre adresse ne permet pas de rejoindre ce CSE. Demandez un code d'invitation à votre CSE.": "adhesion-refusee",
  "Trop de codes erronés. Réessayez dans une heure.": "adhesion-essais",
};

/** Traduit une erreur de join_org en clé fixe (jamais le texte dans l'URL). */
export function erreurAdhesion(message: string | null | undefined): ErreurAdhesion {
  return MESSAGES_JOIN_ORG[message ?? ""] ?? "adhesion-erreur";
}

/**
 * Textes affichés pour chaque clé (repris des messages de join_org, T5a), avec les mots du
 * type de client (migration 22) : « ce CSE » / « cette entreprise »…
 */
export function textesAdhesion(m: Mots): Record<ErreurAdhesion, string> {
  return {
    "adhesion-code": `Code d'invitation invalide, expiré ou déjà utilisé. Demandez un nouveau lien à ${m.votre}.`,
    "adhesion-refusee": `Votre adresse ne permet pas de rejoindre ${m.ce}. Demandez un code d'invitation à ${m.votre}.`,
    "adhesion-essais": "Trop de codes erronés. Réessayez dans une heure.",
    "adhesion-erreur": `Impossible de rejoindre ${m.ce} pour le moment. Réessayez plus tard ou contactez ${m.votre}.`,
  };
}

/** Textes pour un CSE (type par défaut). */
export const TEXTES_ADHESION: Record<ErreurAdhesion, string> = textesAdhesion(motsClient("cse"));

/** Temps restant à attendre pour atteindre le temps de réponse minimal. */
export function attenteRestante(debut: number, maintenant: number, minimum = MIN_RESPONSE_MS): number {
  return Math.max(0, minimum - (maintenant - debut));
}
