// Côté serveur (pages, actions, routes) : CSE de la requête courante (repris de Kollex).
// Les modules lisent le CSE résolu par le proxy ; ils ne le calculent jamais.
import { cache } from "react";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { TENANT_HEADER } from "@/lib/tenant";

/** Informations publiques d'un CSE (platform.get_org_public), visibles avant connexion. */
export type PublicOrg = { name: string; subdomain: string; branding: Record<string, unknown> };

/** Sous-domaine du CSE choisi par src/proxy.ts, ou null. */
export async function getTenantSubdomain(): Promise<string | null> {
  return (await headers()).get(TENANT_HEADER);
}

/** Informations publiques du CSE, ou null s'il n'existe pas. Lues une fois par requête. */
export const getTenantOrg = cache(async (subdomain: string): Promise<PublicOrg | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_org_public", { p_subdomain: subdomain });
  if (error) throw new Error(error.message);
  return (data as PublicOrg[] | null)?.[0] ?? null;
});
