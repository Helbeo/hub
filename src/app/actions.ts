"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { messageErreurBase } from "@/lib/invitations";
import { getSession } from "@/lib/session";
import { estAdminDuCse } from "@/lib/session-state";
import { createClient } from "@/lib/supabase/server";

/** Déconnexion sur CE sous-domaine seulement (les sessions des autres CSE restent ouvertes). */
export async function seDeconnecter() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/");
}

export type ResultatInscription = { ok: true; inscrit: boolean } | { ok: false; erreur: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Événements du CSE (migration 20) : « Je m'inscris » / « Me désinscrire » depuis l'accueil.
 * La base décide (set_registration : membre du CSE de l'événement, inscriptions ouvertes,
 * événement pas encore commencé). Session vérifiée d'abord : membre du CSE de l'adresse.
 */
export async function changerInscription(eventId: string, inscrire: boolean): Promise<ResultatInscription> {
  const session = await getSession();
  if (session?.kind !== "ok") return { ok: false, erreur: "Connectez-vous pour vous inscrire." };
  if (!UUID.test(String(eventId))) return { ok: false, erreur: "Événement introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_registration", { p_event_id: eventId, p_registered: inscrire === true });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, inscrit: (data as { registered?: boolean } | null)?.registered === true };
}

/**
 * Visite guidée de l'administration (migration 24) : terminée ou passée. La base la
 * retient pour l'admin connecté (finish_admin_tour) : elle ne s'affichera plus.
 * Session vérifiée d'abord : admin du CSE de l'adresse.
 */
export async function terminerVisiteAdmin(): Promise<{ ok: boolean }> {
  const session = await getSession();
  if (!estAdminDuCse(session)) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.rpc("finish_admin_tour");
  return { ok: !error };
}
