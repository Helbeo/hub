"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { INVITATION_COOKIE, erreurAdhesion, normalizeDisplayName, normalizeInvitationCode } from "@/lib/adhesion";
import { createClient } from "@/lib/supabase/server";
import { getTenantSubdomain } from "@/lib/tenant-server";

type Reponse = { status?: string };

/**
 * « Rejoindre <CSE> » : join_org(nom, sous-domaine, code du cookie), avec la session
 * du compte (rôle authenticated : la base fait tous les contrôles).
 *  - joined / member → accueil ;
 *  - nom affiché invalide → on reste sur /bienvenue, sans déconnexion ;
 *  - code invalide ou refus → message de join_org (clé fixe), déconnexion locale.
 */
export async function rejoindreCse(formData: FormData) {
  const subdomain = await getTenantSubdomain();
  if (!subdomain) redirect("/");
  const store = await cookies();
  const code = normalizeInvitationCode(store.get(INVITATION_COOKIE)?.value);
  const nom = normalizeDisplayName(formData.get("nom"));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("join_org", { p_display_name: nom, p_subdomain: subdomain, p_code: code });

  if (error?.code === "23514") redirect("/bienvenue?erreur=nom");

  const status = (data as Reponse | null)?.status;
  if (!error && (status === "joined" || status === "member")) {
    store.delete(INVITATION_COOKIE);
    redirect("/");
  }

  store.delete(INVITATION_COOKIE);
  await supabase.auth.signOut({ scope: "local" });
  redirect(`/connexion?erreur=${error ? erreurAdhesion(error.message) : "adhesion-code"}`);
}
