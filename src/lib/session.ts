// Côté serveur : qui est connecté, dans quel CSE, avec quel rôle (adapté de
// src/lib/session.ts de Kollex). Lu une seule fois par requête (cache de React).
// Ne donne aucun droit : les règles RLS de la base décident.
import { cache } from "react";
import type { LigneModule } from "@/lib/modules-regles";
import { createClient } from "@/lib/supabase/server";
import { classifySession, type Membership, type MembershipOrg, type SessionState } from "@/lib/session-state";
import { getTenantOrg, getTenantSubdomain, type PublicOrg } from "@/lib/tenant-server";

/** `modules` : briques du CSE de l'adresse ; toujours vide hors session « ok ». */
export type Session = SessionState & { subdomain: string; tenant: PublicOrg; modules: LigneModule[] };

/** Client de session (schéma platform). */
export type SessionClient = Awaited<ReturnType<typeof createClient>>;

type Row = Membership & { organizations: (MembershipOrg & { org_modules: LigneModule[] }) | null };

/**
 * Adhésion du compte et son CSE, en une requête, sous RLS : un compte ne lit que
 * son adhésion et son propre CSE (platform.memberships, platform.organizations). Les briques
 * viennent avec : ce sont celles du CSE de l'adhésion (jointure sur org_id), sans autre aller-retour.
 */
export async function readMembership(supabase: SessionClient, userId: string) {
  // Seule lecture sans org_id (règle de CLAUDE.md) : elle CHERCHE le CSE du compte,
  // par son identifiant (user_id), avant que le CSE de la session soit connu.
  const { data, error } = await supabase
    .from("memberships")
    .select("user_id, org_id, role, display_name, organizations(name, subdomain, org_modules(module, disabled_at, hidden_at, modules(name)))")
    .eq("user_id", userId)
    .maybeSingle<Row>();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const { organizations, ...membership } = data;
  if (!organizations) return { ...membership, org: null, modules: [] };
  const { org_modules: modules, ...org } = organizations;
  return { ...membership, org, modules };
}

/** Compte connecté (jeton vérifié), son adhésion et les briques de son CSE. */
async function lireCompte() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  const lu = userId ? await readMembership(supabase, userId) : null;
  if (!lu) return { userId, membership: null, modules: [] };
  const { modules, ...membership } = lu;
  return { userId, membership, modules };
}

/** État de la session pour la requête courante (le proxy a déjà vérifié que le CSE existe). */
export const getSession = cache(async (): Promise<Session | null> => {
  const subdomain = await getTenantSubdomain();
  if (!subdomain) return null;
  // En parallèle : ces lectures précèdent tout le contenu de chaque page.
  const [tenant, { userId, membership, modules }] = await Promise.all([getTenantOrg(subdomain), lireCompte()]);
  if (!tenant) return null;
  const state = classifySession({ userId, membership, tenantSubdomain: subdomain });
  return { ...state, subdomain, tenant, modules: state.kind === "ok" ? modules : [] };
});
