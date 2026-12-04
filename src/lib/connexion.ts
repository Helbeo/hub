// Fin de connexion commune au lien (/auth/confirmer) et au code (/connexion) :
// le compte doit appartenir au CSE de l'adresse.
import { redirect } from "next/navigation";
import { readMembership, type SessionClient } from "@/lib/session";
import { classifySession } from "@/lib/session-state";

/**
 * Appelée juste après verifyOtp, avec le client qui porte la nouvelle session.
 *  - ok        → accueil ;
 *  - wrong-org → déconnexion locale, puis « Votre compte appartient au CSE X » ;
 *  - no-org    → /bienvenue, session gardée : le compte peut rejoindre ce CSE (T5b, join_org).
 * (Ne jamais l'appeler dans un try/catch : redirect() lève une exception voulue.)
 */
export async function terminerConnexion(supabase: SessionClient, userId: string, subdomain: string): Promise<never> {
  const state = classifySession({ userId, membership: await readMembership(supabase, userId), tenantSubdomain: subdomain });
  if (state.kind === "ok") redirect("/");
  if (state.kind === "no-org") redirect("/bienvenue");
  await supabase.auth.signOut({ scope: "local" });
  if (state.kind === "wrong-org") redirect(`/connexion/autre-cse?compte=${encodeURIComponent(state.myOrg.subdomain)}`);
  redirect("/connexion");
}
