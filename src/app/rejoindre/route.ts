// Lien d'invitation transmis par l'admin du CSE : /rejoindre?code=XXXX-XXXX (T5b).
// Le code est seulement mis de côté (format vérifié) dans un cookie httpOnly de
// 30 minutes, propre au sous-domaine, puis on passe à la connexion. Sa validité
// n'est connue qu'après la vérification de l'adresse (join_org) : rien n'est révélé ici.
// Il ne passe jamais par l'adresse de retour de l'e-mail (décision T4).
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { INVITATION_COOKIE, INVITATION_TTL_SECONDS, normalizeInvitationCode } from "@/lib/adhesion";
import { sessionCookieOptions } from "@/lib/supabase/cookies";

export async function GET(request: NextRequest) {
  const code = normalizeInvitationCode(request.nextUrl.searchParams.get("code"));
  const store = await cookies();
  if (!code) {
    store.delete(INVITATION_COOKIE);
    redirect("/connexion?erreur=invitation");
  }
  store.set(INVITATION_COOKIE, code, { ...sessionCookieOptions(), maxAge: INVITATION_TTL_SECONDS });
  redirect("/connexion");
}
