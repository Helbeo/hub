"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LOGIN_EMAIL_COOKIE, OTP_TTL_SECONDS, normalizeEmail, normalizeOtpCode } from "@/lib/auth-rules";
import { terminerConnexion } from "@/lib/connexion";
import { sessionCookieOptions } from "@/lib/supabase/cookies";
import { sendLoginEmail } from "@/lib/supabase/otp";
import { createClient } from "@/lib/supabase/server";
import { getRequestOrigin, getTenantSubdomain } from "@/lib/tenant-server";

/** Étape 1 : envoie l'e-mail (lien + code). Même suite que le compte existe ou non. */
export async function demanderConnexion(formData: FormData) {
  const email = normalizeEmail(formData.get("email"));
  if (!email) redirect("/connexion?erreur=email");

  await sendLoginEmail(email, await getRequestOrigin());
  // L'adresse est gardée pour l'étape 2 dans un cookie httpOnly court (jamais dans l'URL).
  (await cookies()).set(LOGIN_EMAIL_COOKIE, email, { ...sessionCookieOptions(), maxAge: OTP_TTL_SECONDS });
  redirect("/connexion?etape=code");
}

/** Étape 2 : vérifie le code à 6 chiffres reçu par e-mail. */
export async function validerCode(formData: FormData) {
  const store = await cookies();
  const email = normalizeEmail(store.get(LOGIN_EMAIL_COOKIE)?.value);
  if (!email) redirect("/connexion?erreur=expire");
  const code = normalizeOtpCode(formData.get("code"));
  if (!code) redirect("/connexion?etape=code&erreur=code");
  const subdomain = await getTenantSubdomain();
  if (!subdomain) redirect("/");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
  if (error || !data.user) redirect("/connexion?etape=code&erreur=code");
  store.delete(LOGIN_EMAIL_COOKIE);
  await terminerConnexion(supabase, data.user.id, subdomain);
}

/** Revenir à l'étape 1 avec une autre adresse. */
export async function changerAdresse() {
  (await cookies()).delete(LOGIN_EMAIL_COOKIE);
  redirect("/connexion");
}
