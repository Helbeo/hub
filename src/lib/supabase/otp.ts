// Envoi de l'e-mail de connexion SANS flux PKCE (décision T4) : client Supabase sans
// session ni stockage, en flux « implicit ». Rien n'est gardé dans le navigateur qui
// demande le lien : le lien et le code fonctionnent depuis n'importe quel appareil.
// (Le client de @supabase/ssr impose PKCE : il sert seulement à vérifier, puis à
// poser le cookie de session.)
import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "./env";
import { emailRedirectTo } from "@/lib/auth-rules";

/**
 * Demande l'e-mail de connexion (lien + code) pour un compte EXISTANT uniquement
 * (shouldCreateUser: false). Ne renvoie rien : la page affiche le même message que
 * le compte existe ou non (aucune énumération).
 */
export async function sendLoginEmail(email: string, origin: string): Promise<void> {
  const { url, publishableKey } = getSupabaseEnv();
  const supabase = createClient(url, publishableKey, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: emailRedirectTo(origin) },
  });
  // Compte inconnu (« Signups not allowed for otp »), limite d'envoi… : volontairement
  // invisible pour le visiteur. Journal serveur seulement, sans l'adresse.
  if (error && error.code !== "otp_disabled") console.warn(`Connexion : envoi refusé (${error.code ?? error.status})`);
}
