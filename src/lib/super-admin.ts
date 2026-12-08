// Super-admins du HUB (éditeur de la plateforme) : statut du compte, garde de l'espace
// /superadmin (création des clients, migration 22) et lectures de cet espace.
// Le statut se lit sur platform.platform_admins (sous RLS : chacun ne voit que sa ligne) ;
// la base revérifie tout (list_clients, create_client, invite_client_admin refusent
// tout compte qui n'est pas super-admin).
// Lectures sans filtre org_id, exceptions nommées dans tests/unit/lectures-cse.test.ts :
// statut du compte (par user_id) et catalogue des modules (commun à tous les clients).
// La liste des clients passe par list_clients : par nature, elle couvre tous les clients.
import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { typeClient, type TypeClient } from "@/lib/clients-regles";

type SessionOk = { membership: { user_id: string } };

/** Vrai si le compte est super-admin (une lecture par requête). */
export const estSuperAdmin = cache(async (userId: string): Promise<boolean> => {
  const { data, error } = await (await createClient())
    .from("platform_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle<{ user_id: string }>();
  if (error) throw new Error(error.message);
  return data !== null;
});

/** Session d'un super-admin connecté sur son client, ou null. */
export async function getSuperAdminSession() {
  const session = await getSession();
  if (session?.kind !== "ok") return null;
  return (await estSuperAdmin(session.membership.user_id)) ? session : null;
}

/** Session d'un super-admin ; sinon page « introuvable » (aucune redirection, rien ne part). */
export async function exigerSuperAdmin() {
  const session = await getSuperAdminSession();
  if (!session) notFound();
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
