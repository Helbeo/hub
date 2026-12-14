"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { INVITATION_COOKIE, JOIN_ATTEMPT_LIMIT, attenteRestante, clientIp, decideEnvoi, ipFingerprint, normalizeInvitationCode } from "@/lib/adhesion";
import { LOGIN_EMAIL_COOKIE, OTP_TTL_SECONDS, normalizeEmail, normalizeOtpCode } from "@/lib/auth-rules";
import { terminerConnexion } from "@/lib/connexion";
import { essaiPermis, noterEchec } from "@/lib/essais-code";
import { canJoin, createPendingAccount, recordJoinAttempt } from "@/lib/supabase/admin";
import { sessionCookieOptions } from "@/lib/supabase/cookies";
import { sendLoginEmail } from "@/lib/supabase/otp";
import { createClient } from "@/lib/supabase/server";
import { getRequestOrigin, getTenantSubdomain } from "@/lib/tenant-server";

/**
 * Étape 1 : envoie l'e-mail (lien + code) — T4, complété en T5b et T6d :
 *  1. essais limités par empreinte d'IP et par CSE (record_join_attempt) ;
 *  2. l'e-mail ne part que si l'adresse a sa place sur CE CSE (can_join, avec le code
 *     du cookie : membre de ce CSE, invitation en cours, domaine autorisé) ; le compte
 *     est créé s'il n'existe pas. Membre d'un autre CSE, adresse inconnue… : rien.
 * Même suite et même délai minimal dans tous les cas, e-mail envoyé ou non : l'envoi
 * (Supabase Auth, SMTP) part APRÈS la réponse (after), qui ne dépend donc que des deux
 * requêtes SQL et de l'attente. Rien ne trahit le chemin suivi.
 */
export async function demanderConnexion(formData: FormData) {
  const email = normalizeEmail(formData.get("email"));
  if (!email) redirect("/connexion?erreur=email");
  const subdomain = await getTenantSubdomain();
  if (!subdomain) redirect("/");

  const debut = Date.now();
  try {
    const decision = await deciderEnvoi(email, subdomain);
    if (decision.envoyer) {
      const origin = await getRequestOrigin();
      after(async () => {
        try {
          if (decision.creerCompte) await createPendingAccount(email);
          await sendLoginEmail(email, origin);
        } catch (e) {
          console.error(`Connexion, envoi : ${e instanceof Error ? e.message : "erreur"}`);
        }
      });
    }
  } catch (e) {
    // Base injoignable… : même réponse pour le visiteur ; journal serveur sans l'adresse.
    console.error(`Connexion, étape 1 : ${e instanceof Error ? e.message : "erreur"}`);
  }
  await new Promise((r) => setTimeout(r, attenteRestante(debut, Date.now())));

  // L'adresse est gardée pour l'étape 2 dans un cookie httpOnly court (jamais dans l'URL).
  (await cookies()).set(LOGIN_EMAIL_COOKIE, email, { ...sessionCookieOptions(), maxAge: OTP_TTL_SECONDS });
  redirect("/connexion?etape=code");
}

async function deciderEnvoi(email: string, subdomain: string): Promise<{ envoyer: boolean; creerCompte: boolean }> {
  const secret = process.env.JOIN_ATTEMPT_SECRET ?? "";
  if (!secret) {
    console.error("Connexion, étape 1 : JOIN_ATTEMPT_SECRET absente, aucun e-mail envoyé.");
    return { envoyer: false, creerCompte: false };
  }
  const h = await headers();
  const essais = await recordJoinAttempt(ipFingerprint(clientIp((n) => h.get(n)), secret), subdomain);
  const code = normalizeInvitationCode((await cookies()).get(INVITATION_COOKIE)?.value);
  // can_join n'est appelée que sous la limite : au-delà, plus rien n'est demandé à la base.
  const peutRejoindre = essais <= JOIN_ATTEMPT_LIMIT ? await canJoin(subdomain, email, code) : false;
  return decideEnvoi({ essais, peutRejoindre });
}

/** Étape 2 : vérifie le code à 8 chiffres reçu par e-mail. */
export async function validerCode(formData: FormData) {
  const store = await cookies();
  const email = normalizeEmail(store.get(LOGIN_EMAIL_COOKIE)?.value);
  if (!email) redirect("/connexion?erreur=expire");
  const code = normalizeOtpCode(formData.get("code"));
  if (!code) redirect("/connexion?etape=code&erreur=code");
  const subdomain = await getTenantSubdomain();
  if (!subdomain) redirect("/");

  // Codes faux limités par IP et par adresse, avant tout appel à Supabase (audit du 13/12/2026).
  if (!(await essaiPermis(subdomain, email))) redirect(TROP_ESSAIS);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
  if (error || !data.user) {
    await noterEchec(subdomain, email);
    redirect(REFUS_CODE);
  }
  // Code d'un compte d'un autre CSE (T6d) : même réponse qu'un code faux, adresse gardée.
  await terminerConnexion(supabase, data.user.id, subdomain, {
    refus: REFUS_CODE,
    siAccepte: async () => {
      store.delete(LOGIN_EMAIL_COOKIE);
    },
  });
}

const REFUS_CODE = "/connexion?etape=code&erreur=code";
const TROP_ESSAIS = "/connexion?etape=code&erreur=essais";

/** Revenir à l'étape 1 avec une autre adresse. */
export async function changerAdresse() {
  (await cookies()).delete(LOGIN_EMAIL_COOKIE);
  redirect("/connexion");
}
