// Côté serveur (pages, actions, routes) : CSE de la requête courante (repris de Kollex).
// Les modules lisent le CSE résolu par le proxy ; ils ne le calculent jamais.
import { cache } from "react";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { TENANT_HEADER } from "@/lib/tenant";
import { typeClient, type TypeClient } from "@/lib/clients-regles";

/** Informations publiques d'un client (platform.get_org_public), visibles avant connexion. Type : migration 22. */
export type PublicOrg = { name: string; subdomain: string; branding: Record<string, unknown>; kind: TypeClient };

/** Sous-domaine du CSE choisi par src/proxy.ts, ou null. */
export async function getTenantSubdomain(): Promise<string | null> {
  return (await headers()).get(TENANT_HEADER);
}

/** Informations publiques du CSE, ou null s'il n'existe pas. Lues une fois par requête. */
export const getTenantOrg = cache(async (subdomain: string): Promise<PublicOrg | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_org_public", { p_subdomain: subdomain });
  if (error) throw new Error(error.message);
  const org = (data as PublicOrg[] | null)?.[0];
  return org ? { ...org, kind: typeClient(org.kind) } : null;
});

/**
 * Origine de la requête (http(s)://hôte[:port]), pour l'adresse de retour du lien de
 * connexion (repris de Kollex). Supabase refuse toute adresse hors de sa liste autorisée.
 */
export async function getRequestOrigin(): Promise<string> {
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000").split(",")[0].trim();
  const local = host === "localhost" || host.startsWith("localhost:") || /\.localhost(:\d+)?$/.test(host);
  const proto = (h.get("x-forwarded-proto") ?? (local ? "http" : "https")).split(",")[0].trim();
  return `${proto === "http" ? "http" : "https"}://${host}`;
}
