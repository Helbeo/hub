"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { INVITATION_COOKIE, JOIN_ATTEMPT_LIMIT, attenteRestante, clientIp, decideEnvoi, ipFingerprint, normalizeInvitationCode } from "@/lib/adhesion";
import { LOGIN_EMAIL_COOKIE, OTP_TTL_SECONDS, normalizeEmail, normalizeOtpCode } from "@/lib/auth-rules";
import { terminerConnexion } from "@/lib/connexion";
import { canJoin, createPendingAccount, recordJoinAttempt } from "@/lib/supabase/admin";
import { sessionCookieOptions } from "@/lib/supabase/cookies";
import { sendLoginEmail } from "@/lib/supabase/otp";
import { createClient } from "@/lib/supabase/server";
import { getRequestOrigin, getTenantSubdomain } from "@/lib/tenant-server";

/**
 * Étape 1 : envoie l'e-mail (lien + code) — T4, complété en T5b :
 *  1. essais limités par empreinte d'IP et par CSE (record_join_attempt) ;
 *  2. adresse autorisée à rejoindre ce CSE (can_join, avec le code du cookie) :
 *     le compte est créé s'il n'existe pas, puis l'e-mail part ;
 *  3. sinon l'e-mail ne part que si le compte existe déjà.
 * Même suite et même délai minimal dans tous les cas : rien ne trahit le chemin suivi.
 */
export async function demanderConnexion(formData: FormData) {
  const email = normalizeEmail(formData.get("email"));
  if (!email) redirect("/connexion?erreur=email");
  const subdomain = await getTenantSubdomain();
  if (!subdomain) redirect("/");

  const debut = Date.now();
  try {
    await envoyerSiAutorise(email, subdomain);
  } catch (e) {
    // Base injoignable… : même réponse pour le visiteur ; journal serveur sans l'adresse.
    console.error(`Connexion, étape 1 : ${e instanceof Error ? e.message : "erreur"}`);
  }
  await new Promise((r) => setTimeout(r, attenteRestante(debut, Date.now())));

  // L'adresse est gardée pour l'étape 2 dans un cookie httpOnly court (jamais dans l'URL).
  (await cookies()).set(LOGIN_EMAIL_COOKIE, email, { ...sessionCookieOptions(), maxAge: OTP_TTL_SECONDS });
  redirect("/connexion?etape=code");
}

async function envoyerSiAutorise(email: string, subdomain: string) {
  const secret = process.env.JOIN_ATTEMPT_SECRET ?? "";
  if (!secret) {
    console.error("Connexion, étape 1 : JOIN_ATTEMPT_SECRET absente, aucun e-mail envoyé.");
    return;
  }
  const h = await headers();
  const essais = await recordJoinAttempt(ipFingerprint(clientIp((n) => h.get(n)), secret), subdomain);
  const code = normalizeInvitationCode((await cookies()).get(INVITATION_COOKIE)?.value);
  // can_join n'est appelée que sous la limite : au-delà, plus rien n'est demandé à la base.
  const peutRejoindre = essais <= JOIN_ATTEMPT_LIMIT ? await canJoin(subdomain, email, code) : false;
  const { envoyer, creerCompte } = decideEnvoi({ essais, peutRejoindre });
  if (!envoyer) return;
  if (creerCompte) await createPendingAccount(email);
  await sendLoginEmail(email, await getRequestOrigin());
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
