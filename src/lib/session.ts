// Côté serveur : qui est connecté, dans quel CSE, avec quel rôle (adapté de
// src/lib/session.ts de Kollex). Lu une seule fois par requête (cache de React).
// Ne donne aucun droit : les règles RLS de la base décident.
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { classifySession, type Membership, type MembershipOrg, type SessionState } from "@/lib/session-state";
import { getTenantOrg, getTenantSubdomain, type PublicOrg } from "@/lib/tenant-server";

export type Session = SessionState & { subdomain: string; tenant: PublicOrg };

/** Client de session (schéma platform). */
export type SessionClient = Awaited<ReturnType<typeof createClient>>;

type Row = Membership & { organizations: MembershipOrg | null };

/**
 * Adhésion du compte et son CSE, en une requête, sous RLS : un compte ne lit que
 * son adhésion et son propre CSE (platform.memberships, platform.organizations).
 */
export async function readMembership(supabase: SessionClient, userId: string) {
  // Seule lecture sans org_id (règle de CLAUDE.md) : elle CHERCHE le CSE du compte,
  // par son identifiant (user_id), avant que le CSE de la session soit connu.
  const { data, error } = await supabase
    .from("memberships")
    .select("user_id, org_id, role, display_name, organizations(name, subdomain)")
    .eq("user_id", userId)
    .maybeSingle<Row>();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const { organizations, ...membership } = data;
  return { ...membership, org: organizations };
}

/** État de la session pour la requête courante (le proxy a déjà vérifié que le CSE existe). */
export const getSession = cache(async (): Promise<Session | null> => {
  const subdomain = await getTenantSubdomain();
  if (!subdomain) return null;
  const [tenant, supabase] = await Promise.all([getTenantOrg(subdomain), createClient()]);
  if (!tenant) return null;

  const { data } = await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  const membership = userId ? await readMembership(supabase, userId) : null;
  return { ...classifySession({ userId, membership, tenantSubdomain: subdomain }), subdomain, tenant };
});
