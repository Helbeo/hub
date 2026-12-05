// Fin de connexion commune au lien (/auth/confirmer) et au code (/connexion) :
// le compte doit appartenir au CSE de l'adresse.
import { redirect } from "next/navigation";
import { readMembership, type SessionClient } from "@/lib/session";
import { classifySession } from "@/lib/session-state";

/**
 * Appelée juste après verifyOtp, avec le client qui porte la nouvelle session.
 *  - ok        → accueil ;
 *  - no-org    → /bienvenue, session gardée : le compte peut rejoindre ce CSE (T5b, join_org) ;
 *  - wrong-org → déconnexion locale, puis `refus` : la même page qu'un code faux ou un
 *    lien invalide (T6d). Rien ne révèle que le compte existe, ni à quel CSE il appartient.
 * `siAccepte` s'exécute seulement si la session est gardée.
 * (Ne jamais l'appeler dans un try/catch : redirect() lève une exception voulue.)
 */
export async function terminerConnexion(
  supabase: SessionClient,
  userId: string,
  subdomain: string,
  options: { refus: string; siAccepte?: () => Promise<void> },
): Promise<never> {
  const state = classifySession({ userId, membership: await readMembership(supabase, userId), tenantSubdomain: subdomain });
  if (state.kind === "ok" || state.kind === "no-org") {
    await options.siAccepte?.();
    redirect(state.kind === "ok" ? "/" : "/bienvenue");
  }
  await supabase.auth.signOut({ scope: "local" });
  redirect(options.refus);
}
