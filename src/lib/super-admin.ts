// Super-admins du HUB (éditeur de la plateforme) : statut du compte, garde de l'espace de
// la plateforme (admin.<domaine>, src/app/plateforme : création des clients, migration 22)
// et lectures de cet espace. Cet espace n'est rattaché à aucun CSE : la session est celle
// de admin.<domaine> (cookie limité à ce sous-domaine), sans adhésion exigée.
// Le statut se lit sur platform.platform_admins (sous RLS : chacun ne voit que sa ligne) ;
// la base revérifie tout (list_clients, create_client, invite_client_admin refusent
// tout compte qui n'est pas super-admin).
// Lectures sans filtre org_id, exceptions nommées dans tests/unit/lectures-cse.test.ts :
// statut du compte (par user_id) et catalogue des modules (commun à tous les clients).
// La liste des clients passe par list_clients : par nature, elle couvre tous les clients.
import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { typeClient, type TypeClient } from "@/lib/clients-regles";
import { PLATEFORME_HEADER } from "@/lib/tenant";

type SessionOk = { membership: { user_id: string } };

type ClientSupabase = Awaited<ReturnType<typeof createClient>>;

/** Vrai si le compte est super-admin (une lecture par requête). */
export const estSuperAdmin = cache(async (userId: string): Promise<boolean> =>
  lireSuperAdmin(await createClient(), userId),
);

/** Lecture du statut avec un client donné (juste après verifyOtp : celui qui porte la session). */
export async function lireSuperAdmin(supabase: ClientSupabase, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("platform_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle<{ user_id: string }>();
  if (error) throw new Error(error.message);
  return data !== null;
}

/** Vrai si la requête vient de l'hôte de la plateforme (en-tête posé par src/proxy.ts). */
export async function surPlateforme(): Promise<boolean> {
  return (await headers()).get(PLATEFORME_HEADER) === "1";
}

/** Compte connecté sur l'hôte de la plateforme (identifiant), ou null. */
export const compteConnectePlateforme = cache(async (): Promise<string | null> => {
  if (!(await surPlateforme())) return null;
  const { data } = await (await createClient()).auth.getClaims();
  return typeof data?.claims?.sub === "string" ? data.claims.sub : null;
});

/** Super-admin connecté sur l'hôte de la plateforme (identifiant), ou null. */
export async function getSuperAdminSession(): Promise<{ userId: string } | null> {
  const userId = await compteConnectePlateforme();
  return userId && (await estSuperAdmin(userId)) ? { userId } : null;
}

/** Page de la plateforme : hors de admin.<domaine> → « introuvable » (rien ne part). */
export async function exigerPlateforme(): Promise<void> {
  if (!(await surPlateforme())) notFound();
}

/**
 * Page réservée aux super-admins : hors de admin.<domaine> → « introuvable » ; visiteur
 * ou compte qui n'est pas super-admin → page de connexion de la plateforme.
 */
export async function exigerSuperAdmin(): Promise<{ userId: string }> {
  await exigerPlateforme();
  const session = await getSuperAdminSession();
  if (!session) redirect("/connexion");
  return session;
}

/** Vrai si la session est celle d'un super-admin (liens). */
export async function sessionSuperAdmin(session: SessionOk | null): Promise<boolean> {
  return session ? estSuperAdmin(session.membership.user_id) : false;
}

export type Client = {
  id: string;
  kind: TypeClient;
  name: string;
  subdomain: string;
  branding: Record<string, unknown>;
  email_domains: string[];
  created_at: string;
  modules: string[];
  members: number;
  admins: number;
  pending_admin_email: string | null;
  pending_admin_expires_at: string | null;
};

/** Tous les clients, les plus récents d'abord (platform.list_clients, super-admins seulement). */
export async function lireClients(): Promise<Client[]> {
  const { data, error } = await (await createClient()).rpc("list_clients");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Client[]).map((c) => ({ ...c, kind: typeClient(c.kind) }));
}

export type ModuleCatalogue = { code: string; name: string };

/** Catalogue des modules (platform.modules), commun à tous les clients. */
export async function lireCatalogueModules(): Promise<ModuleCatalogue[]> {
  const { data, error } = await (await createClient())
    .from("modules")
    .select("code, name")
    .order("name")
    .returns<ModuleCatalogue[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}
