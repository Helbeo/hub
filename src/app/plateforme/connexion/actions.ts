"use server";

// Connexion à l'espace de la plateforme (admin.<domaine>, migration 23). Même parcours que
// la connexion d'un CSE (src/app/connexion/actions.ts) : lien + code, sans PKCE, et même
// réponse dans le même délai quelle que soit l'adresse. Différence : l'e-mail ne part que
// pour un super-admin (can_access_platform), et aucun compte n'est jamais créé ici.
// Après le code : un compte qui n'est pas super-admin est déconnecté (session locale) et
// reçoit le même refus qu'un code faux.
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { JOIN_ATTEMPT_LIMIT, attenteRestante, clientIp, ipFingerprint } from "@/lib/adhesion";
import { LOGIN_EMAIL_COOKIE, OTP_TTL_SECONDS, normalizeEmail, normalizeOtpCode, normalizeTokenHash } from "@/lib/auth-rules";
import { canAccessPlatform, recordJoinAttempt } from "@/lib/supabase/admin";
import { sessionCookieOptions } from "@/lib/supabase/cookies";
import { sendLoginEmail } from "@/lib/supabase/otp";
import { essaiPermis, noterEchec } from "@/lib/essais-code";
import { createClient } from "@/lib/supabase/server";
import { lireSuperAdmin, surPlateforme } from "@/lib/super-admin";
import { PLATEFORME_SUBDOMAIN } from "@/lib/tenant";
import { getRequestOrigin } from "@/lib/tenant-server";

const REFUS_CODE = "/connexion?etape=code&erreur=code";
const REFUS_LIEN = "/auth/confirmer?erreur=lien";
const TROP_ESSAIS = "/connexion?etape=code&erreur=essais";

/** Étape 1 : e-mail (lien + code) pour un super-admin seulement ; même suite pour toute adresse. */
export async function demanderConnexionPlateforme(formData: FormData) {
  if (!(await surPlateforme())) redirect("/");
  const email = normalizeEmail(formData.get("email"));
  if (!email) redirect("/connexion?erreur=email");

  const debut = Date.now();
  try {
    if (await peutRecevoir(email)) {
      const origin = await getRequestOrigin();
      after(async () => {
        try {
          await sendLoginEmail(email, origin);
        } catch (e) {
          console.error(`Connexion plateforme, envoi : ${e instanceof Error ? e.message : "erreur"}`);
        }
      });
    }
  } catch (e) {
    console.error(`Connexion plateforme, étape 1 : ${e instanceof Error ? e.message : "erreur"}`);
  }
  await new Promise((r) => setTimeout(r, attenteRestante(debut, Date.now())));

  (await cookies()).set(LOGIN_EMAIL_COOKIE, email, { ...sessionCookieOptions(), maxAge: OTP_TTL_SECONDS });
  redirect("/connexion?etape=code");
}

/** Essais limités par empreinte d'IP (comme un CSE, sous le nom « admin »), puis super-admin ? */
async function peutRecevoir(email: string): Promise<boolean> {
  const secret = process.env.JOIN_ATTEMPT_SECRET ?? "";
  if (!secret) {
    console.error("Connexion plateforme : JOIN_ATTEMPT_SECRET absente, aucun e-mail envoyé.");
    return false;
  }
  const h = await headers();
  const essais = await recordJoinAttempt(ipFingerprint(clientIp((n) => h.get(n)), secret), PLATEFORME_SUBDOMAIN);
  return essais <= JOIN_ATTEMPT_LIMIT && (await canAccessPlatform(email));
}

/** Étape 2 : code à 8 chiffres. */
export async function validerCodePlateforme(formData: FormData) {
  if (!(await surPlateforme())) redirect("/");
  const store = await cookies();
  const email = normalizeEmail(store.get(LOGIN_EMAIL_COOKIE)?.value);
  if (!email) redirect("/connexion?erreur=expire");
  const code = normalizeOtpCode(formData.get("code"));
  if (!code) redirect(REFUS_CODE);

  // Codes faux limités par IP et par adresse, avant tout appel à Supabase (audit du 13/12/2026).
  if (!(await essaiPermis(PLATEFORME_SUBDOMAIN, email))) redirect(TROP_ESSAIS);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
  if (error || !data.user) {
    await noterEchec(PLATEFORME_SUBDOMAIN, email);
    redirect(REFUS_CODE);
  }
  await terminer(supabase, data.user.id, REFUS_CODE);
  store.delete(LOGIN_EMAIL_COOKIE);
  redirect("/");
}

/** Lien de l'e-mail : le clic (POST) consomme le lien, jamais son ouverture. */
export async function confirmerConnexionPlateforme(formData: FormData) {
  if (!(await surPlateforme())) redirect("/");
  const tokenHash = normalizeTokenHash(formData.get("token_hash"));
  if (!tokenHash) redirect(REFUS_LIEN);
  if (!(await essaiPermis(PLATEFORME_SUBDOMAIN, null))) redirect("/connexion?erreur=essais");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
  if (error || !data.user) {
    await noterEchec(PLATEFORME_SUBDOMAIN, null);
    redirect(REFUS_LIEN);
  }
  await terminer(supabase, data.user.id, REFUS_LIEN);
  redirect("/");
}

/** Compte qui n'est pas super-admin : déconnexion locale et même refus qu'un code faux. */
async function terminer(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, refus: string) {
  if (await lireSuperAdmin(supabase, userId)) return;
  await supabase.auth.signOut({ scope: "local" });
  redirect(refus);
}

/** Revenir à l'étape 1 avec une autre adresse. */
export async function changerAdressePlateforme() {
  if (!(await surPlateforme())) redirect("/");
  (await cookies()).delete(LOGIN_EMAIL_COOKIE);
  redirect("/connexion");
}

/** Déconnexion de l'espace de la plateforme seulement (les sessions des CSE restent). */
export async function seDeconnecterPlateforme() {
  if (!(await surPlateforme())) redirect("/");
  await (await createClient()).auth.signOut({ scope: "local" });
  redirect("/connexion");
}
