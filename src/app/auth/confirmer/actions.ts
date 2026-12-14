"use server";

import { redirect } from "next/navigation";
import { normalizeTokenHash } from "@/lib/auth-rules";
import { terminerConnexion } from "@/lib/connexion";
import { essaiPermis, noterEchec } from "@/lib/essais-code";
import { createClient } from "@/lib/supabase/server";
import { getTenantSubdomain } from "@/lib/tenant-server";

/**
 * Clic sur « Me connecter » (POST) : c'est seulement ici que le lien est consommé.
 * Ouvrir le lien (GET, filtres anti-phishing compris) ne fait qu'afficher le bouton.
 */
export async function confirmerConnexion(formData: FormData) {
  const tokenHash = normalizeTokenHash(formData.get("token_hash"));
  if (!tokenHash) redirect("/auth/confirmer?erreur=lien");
  const subdomain = await getTenantSubdomain();
  if (!subdomain) redirect("/");

  // Liens faux limités par IP, avant tout appel à Supabase (audit du 13/12/2026).
  if (!(await essaiPermis(subdomain, null))) redirect("/connexion?erreur=essais");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
  if (error || !data.user) {
    await noterEchec(subdomain, null);
    redirect("/auth/confirmer?erreur=lien");
  }
  // Lien d'un compte d'un autre CSE (T6d) : même réponse qu'un lien invalide.
  await terminerConnexion(supabase, data.user.id, subdomain, { refus: "/auth/confirmer?erreur=lien" });
}
