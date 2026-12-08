// Clients du HUB (migration 22) : type (CSE ou société), mots des écrans selon le type,
// et lecture du formulaire de création de l'espace super-admin. Sans dépendance : testé
// seul (tests/unit/clients.test.ts). La base revérifie tout (platform.create_client).
import { ACCENT_NEUTRE } from "./accent.ts";

export type TypeClient = "cse" | "societe";

export const TYPES_CLIENT: readonly { code: TypeClient; libelle: string; aide: string }[] = [
  { code: "cse", libelle: "CSE", aide: "Comité social et économique : le CSE offre le HUB à ses salariés." },
  { code: "societe", libelle: "Société", aide: "Entreprise cliente en direct : les écrans disent « entreprise » au lieu de « CSE »." },
];

/** Type lu de la base ; toute autre valeur (ancienne réponse, absence) → cse. */
export function typeClient(valeur: unknown): TypeClient {
  return valeur === "societe" ? "societe" : "cse";
}

export function libelleType(type: TypeClient): string {
  return type === "societe" ? "Société" : "CSE";
}

/**
 * Mots des écrans des salariés selon le type (décision du 08/12/2026) : « CSE » pour un
 * CSE, « entreprise » pour une société. Les phrases s'écrivent avec ces mots :
 * `Contactez ${m.votre}.` → « Contactez votre CSE. » / « Contactez votre entreprise. »
 */
export type Mots = {
  /** « CSE » / « entreprise » */
  nom: string;
  /** « le CSE » / « l'entreprise » */
  le: string;
  /** « ce CSE » / « cette entreprise » */
  ce: string;
  /** « votre CSE » / « votre entreprise » */
  votre: string;
  /** « du CSE » / « de l'entreprise » */
  du: string;
  /** « dans le CSE » / « dans l'entreprise » */
  dans: string;
};

const MOTS: Record<TypeClient, Mots> = {
  cse: { nom: "CSE", le: "le CSE", ce: "ce CSE", votre: "votre CSE", du: "du CSE", dans: "dans le CSE" },
  societe: { nom: "entreprise", le: "l'entreprise", ce: "cette entreprise", votre: "votre entreprise", du: "de l'entreprise", dans: "dans l'entreprise" },
};

export function motsClient(type: unknown): Mots {
  return MOTS[typeClient(type)];
}

/** Première lettre en majuscule (« le CSE » → « Le CSE »). */
export function majuscule(texte: string): string {
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

// -----------------------------------------------------------------------------
// Formulaire « Nouveau client »
// -----------------------------------------------------------------------------
/** Couleur proposée : l'accent neutre du HUB (src/lib/accent.ts), à remplacer par celle du client. */
export const COULEUR_PAR_DEFAUT = ACCENT_NEUTRE;
export const DOMAINES_MAX = 20;
const SOUS_DOMAINE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const COULEUR = /^#[0-9a-f]{6}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const DOMAINE = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

/** Sous-domaine proposé d'après le nom (« CSE Acme Énergie » → « acme-energie »). */
export function suggestionSousDomaine(nom: string): string {
  return nom
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^\s*cse\s+/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

/** Domaines saisis (séparés par des virgules, espaces ou retours à la ligne), sans « @ » ni doublon. */
export function lireDomaines(texte: string): string[] {
  const domaines = texte
    .split(/[\s,;]+/)
    .map((d) => d.trim().toLowerCase().replace(/^@+/, ""))
    .filter(Boolean);
  return [...new Set(domaines)].sort();
}

export type ParametresClient = {
  p_kind: TypeClient;
  p_name: string;
  p_subdomain: string;
  p_color: string;
  p_email_domains: string[];
  p_modules: string[];
  p_admin_email: string;
};

type Lecture = { ok: true; valeur: ParametresClient } | { ok: false; erreur: string };

/** Contrôles du formulaire avant l'appel à la base (mêmes règles, messages lisibles). */
export function parametresClient(get: (nom: string) => unknown, getAll: (nom: string) => unknown[]): Lecture {
  const texte = (nom: string) => (typeof get(nom) === "string" ? (get(nom) as string).trim() : "");
  const kind = texte("type");
  if (kind !== "cse" && kind !== "societe") return { ok: false, erreur: "Choisissez le type de client : CSE ou société." };
  const name = texte("nom");
  if (name.length < 1 || name.length > 120) return { ok: false, erreur: "Nom invalide : 1 à 120 caractères." };
  const subdomain = texte("sous_domaine").toLowerCase();
  if (!SOUS_DOMAINE.test(subdomain) || subdomain.includes("--")) {
    return { ok: false, erreur: "Sous-domaine invalide : 3 à 40 lettres minuscules, chiffres ou tirets (ni au début, ni à la fin, ni deux de suite)." };
  }
  const color = texte("couleur").toLowerCase();
  if (!COULEUR.test(color)) return { ok: false, erreur: "Couleur invalide : format #rrggbb." };
  const domaines = lireDomaines(texte("domaines"));
  if (domaines.length > DOMAINES_MAX) return { ok: false, erreur: "Vingt domaines e-mail au plus." };
  const mauvais = domaines.find((d) => !DOMAINE.test(d));
  if (mauvais) return { ok: false, erreur: `Domaine e-mail invalide : ${mauvais}.` };
  const modules = [...new Set(getAll("modules").filter((m): m is string => typeof m === "string" && m !== ""))].sort();
  const email = texte("email_admin").toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, erreur: "Adresse e-mail du premier admin invalide." };
  return {
    ok: true,
    valeur: { p_kind: kind, p_name: name, p_subdomain: subdomain, p_color: color, p_email_domains: domaines, p_modules: modules, p_admin_email: email },
  };
}

/** Message prêt à envoyer au premier admin (l'e-mail de connexion part au moment où il se connecte). */
export function messageBienvenueAdmin(input: { nom: string; lien: string; email: string; expireLe: string }): string {
  return [
    "Bonjour,",
    "",
    `L'espace ${input.nom} est ouvert. Vous en êtes l'administrateur.`,
    "",
    `1. Ouvrez ${input.lien}`,
    `2. Saisissez votre adresse ${input.email} : vous recevrez un code de connexion par e-mail.`,
    "3. Indiquez votre nom, puis invitez les salariés depuis « Administration ».",
    "",
    `Cette invitation est valable jusqu'au ${input.expireLe} et ne fonctionne qu'avec cette adresse.`,
  ].join("\n");
}
