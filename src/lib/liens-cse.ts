// Côté serveur : liens complets vers une page d'un CSE, d'après l'hôte de la requête
// (sous-domaine ; ?cse= seulement en dev sans sous-domaine). Règle : orgUrl (auth-rules).
import { orgUrl } from "@/lib/auth-rules";
import { PLATEFORME_SUBDOMAIN, isDevEnvironment, readAppEnv } from "@/lib/tenant";
import { getRequestOrigin } from "@/lib/tenant-server";

export async function lienCse(subdomain: string, path: string, params?: Record<string, string>): Promise<string | null> {
  const origin = new URL(await getRequestOrigin());
  const env = readAppEnv();
  return orgUrl({
    subdomain,
    rootDomain: env.rootDomain,
    protocol: origin.protocol === "http:" ? "http:" : "https:",
    host: origin.host,
    dev: isDevEnvironment(env),
    path,
    params,
  });
}

/**
 * Lien vers l'espace de la plateforme (admin.<domaine>), ou null quand la requête n'est
 * pas sous le domaine racine (préversion sans sous-domaine) : jamais de ?cse=admin.
 */
export async function lienPlateforme(): Promise<string | null> {
  const origin = new URL(await getRequestOrigin());
  const root = (readAppEnv().rootDomain ?? "").trim().toLowerCase();
  const host = origin.host.toLowerCase();
  if (!root || !(host === root || host.endsWith(`.${root}`))) return null;
  return `${origin.protocol}//${PLATEFORME_SUBDOMAIN}.${root}/`;
}
