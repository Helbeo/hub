// E-mail envoyé à la création d'une invitation nominative (décision de Lucas du 10/12/2026).
// C'est l'e-mail de connexion habituel (lien + code, modèle Supabase), envoyé par le
// serveur au lieu d'attendre que la personne le demande sur /connexion. Mêmes règles
// que demanderConnexion (src/app/connexion/actions.ts) :
//   • rien ne part si platform.can_join refuse (membre d'un autre CSE, membre retiré…) ;
//   • compte créé seulement après ce « oui » (createPendingAccount) ;
//   • l'admin voit le même message dans tous les cas (aucune énumération des comptes) ;
//   • l'envoi part APRÈS la réponse (after) : même délai, échec seulement journalisé.
// Le lien mène au sous-domaine du CSE (lienCse), même quand l'invitation est créée depuis
// admin.<domaine> (premier admin d'un client).
import "server-only";
import { after } from "next/server";
import { lienCse } from "@/lib/liens-cse";
import { canJoin, createPendingAccount } from "@/lib/supabase/admin";
import { sendLoginEmail } from "@/lib/supabase/otp";

/** Programme l'e-mail de connexion de la personne invitée (après la réponse). */
export async function envoyerEmailInvitation(subdomain: string, email: string): Promise<void> {
  const lien = await lienCse(subdomain, "/");
  if (!lien) {
    console.warn("Invitation : pas d'adresse pour ce CSE, aucun e-mail envoyé.");
    return;
  }
  const origin = new URL(lien).origin;
  after(async () => {
    try {
      if (!(await canJoin(subdomain, email, null))) return;
      await createPendingAccount(email);
      await sendLoginEmail(email, origin);
    } catch (e) {
      // Journal serveur seulement, sans l'adresse.
      console.error(`Invitation, envoi de l'e-mail : ${e instanceof Error ? e.message : "erreur"}`);
    }
  });
}
