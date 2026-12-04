// Côté serveur : liens complets vers une page d'un CSE, d'après l'hôte de la requête
// (sous-domaine ; ?cse= seulement en dev sans sous-domaine). Règle : orgUrl (auth-rules).
import { orgUrl } from "@/lib/auth-rules";
import { isDevEnvironment, readAppEnv } from "@/lib/tenant";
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
