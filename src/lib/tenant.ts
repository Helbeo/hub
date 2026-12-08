// Choix du CSE (« tenant ») pour une requête. Adapté de src/lib/tenant.ts de Kollex.
//
// • En production : uniquement par le sous-domaine, <cse>.<ROOT_DOMAIN>.
// • En développement (base Supabase « dev » ou « local », hors déploiement de
//   production Vercel) : on peut aussi choisir le CSE avec ?cse=demo-a — utile pour
//   les préversions Vercel, où les sous-domaines ne fonctionnent pas. Le choix est
//   gardé dans un cookie pour les pages suivantes.
//   En production, ?cse= et le cookie sont ignorés, et le cookie est effacé.
//
// Les modules lisent le CSE résolu (src/lib/tenant-server.ts), ils ne le calculent jamais.
// Ce fichier n'importe rien : il est testé seul (tests/unit/tenant.test.ts).
// Non repris de Kollex : identifiant de projet en dur, connexion par mot de passe.

/** En-tête interne posé par le proxy (toujours supprimé puis recalculé). */
export const TENANT_HEADER = "x-hub-cse";

/**
 * Espace de la plateforme (super-admins, création des clients) : admin.<ROOT_DOMAIN>.
 * Au-dessus de tous les clients : il n'est rattaché à aucun CSE. Le proxy y sert les
 * pages de src/app/plateforme, et seulement elles (PLATEFORME_PREFIX, jamais visible).
 */
export const PLATEFORME_SUBDOMAIN = "admin";
export const PLATEFORME_PREFIX = "/plateforme";
/** En-tête interne posé par le proxy sur l'hôte de la plateforme (toujours supprimé puis recalculé). */
export const PLATEFORME_HEADER = "x-hub-plateforme";
export const CSE_PARAM = "cse";
export const CSE_COOKIE = "hub_cse";

// Même format que la contrainte de platform.organizations.subdomain.
const SUBDOMAIN_RE = /^[a-z0-9-]{3,40}$/;
const RESERVED = new Set(["www", "app", "api", "admin"]);

export type AppEnv = {
  /** "local", "dev" ou "prod" (variable SUPABASE_ENV). */
  supabaseEnv?: string;
  /** "production", "preview" ou "development" (variable VERCEL_ENV, fournie par Vercel). */
  vercelEnv?: string;
  /** Domaine racine, ex. "localhost:3000" ou le futur domaine (variable ROOT_DOMAIN). */
  rootDomain?: string;
};

export function readAppEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  return {
    supabaseEnv: source.SUPABASE_ENV,
    vercelEnv: source.VERCEL_ENV,
    rootDomain: source.ROOT_DOMAIN,
  };
}

/**
 * Environnement de développement : base Supabase « dev » ou « local », et jamais un
 * déploiement de production Vercel. Ouvre le choix du CSE par ?cse=.
 * Variables absentes ou autre valeur : règles de production.
 */
export function isDevEnvironment(env: AppEnv): boolean {
  return (env.supabaseEnv === "dev" || env.supabaseEnv === "local") && env.vercelEnv !== "production";
}

/** Sous-domaine de CSE au bon format (minuscules, non réservé), ou null. */
export function normalizeCse(value: string | null | undefined): string | null {
  const v = (value ?? "").trim().toLowerCase();
  return SUBDOMAIN_RE.test(v) && !RESERVED.has(v) ? v : null;
}

/** Sous-domaine du CSE d'après l'hôte, ou null (domaine racine, autre domaine, autre port…). */
export function subdomainFromHost(host: string, rootDomain?: string): string | null {
  if (!rootDomain) return null;
  const h = host.trim().toLowerCase();
  const root = rootDomain.trim().toLowerCase();
  if (!root || !h.endsWith(`.${root}`)) return null;
  const label = h.slice(0, -(root.length + 1));
  if (label.includes(".")) return null;
  return normalizeCse(label);
}

/** Vrai si l'hôte est celui de la plateforme : admin.<ROOT_DOMAIN> (sous-domaine seulement, jamais ?cse=). */
export function isPlateformeHost(host: string, rootDomain?: string): boolean {
  if (!rootDomain) return false;
  const h = host.trim().toLowerCase();
  const root = rootDomain.trim().toLowerCase();
  return root !== "" && h === `${PLATEFORME_SUBDOMAIN}.${root}`;
}

/** Chemin interne d'une page de la plateforme : « / » → « /plateforme », « /nouveau » → « /plateforme/nouveau ». */
export function cheminPlateforme(pathname: string): string {
  return pathname === "/" ? PLATEFORME_PREFIX : `${PLATEFORME_PREFIX}${pathname}`;
}

/** Vrai pour un chemin interne de la plateforme (/plateforme…), jamais servi tel quel. */
export function estCheminPlateforme(pathname: string): boolean {
  return pathname === PLATEFORME_PREFIX || pathname.startsWith(`${PLATEFORME_PREFIX}/`);
}

export type TenantResolution = {
  /** CSE retenu (sous-domaine), ou null. */
  subdomain: string | null;
  source: "subdomain" | "query" | "cookie" | null;
  /** Valeur à mémoriser dans le cookie (dev uniquement, si le CSE existe). */
  setCookie: string | null;
  /** Le cookie de choix doit être effacé. */
  clearCookie: boolean;
};

export function resolveTenant(input: {
  host: string;
  queryCse: string | null;
  cookieCse: string | null;
  env: AppEnv;
}): TenantResolution {
  const fromHost = subdomainFromHost(input.host, input.env.rootDomain);
  if (fromHost) {
    return { subdomain: fromHost, source: "subdomain", setCookie: null, clearCookie: input.cookieCse != null };
  }

  if (!isDevEnvironment(input.env)) {
    // Production : ?cse= et le cookie sont ignorés (et le cookie effacé).
    return { subdomain: null, source: null, setCookie: null, clearCookie: input.cookieCse != null };
  }

  if (input.queryCse != null) {
    const q = normalizeCse(input.queryCse);
    if (q) return { subdomain: q, source: "query", setCookie: q, clearCookie: false };
    // ?cse= vide ou invalide : on oublie le choix.
    return { subdomain: null, source: null, setCookie: null, clearCookie: input.cookieCse != null };
  }

  const c = normalizeCse(input.cookieCse);
  if (c) return { subdomain: c, source: "cookie", setCookie: null, clearCookie: false };
  return { subdomain: null, source: null, setCookie: null, clearCookie: input.cookieCse != null };
}
