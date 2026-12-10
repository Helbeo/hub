"use server";

// Membres (T5d) : retrait par la base (remove_member : admin de son CSE, ni soi-même,
// ni le dernier admin ; journalisé ; retour bloqué). En option, révocation du code
// collectif avec lequel la personne a rejoint (la vraie parade : le blocage est lié au
// compte, un intrus peut revenir avec une autre adresse).
import { refresh } from "next/cache";
import { retirerPhotosDuMembre } from "@/lib/annonces";
import { getAdminSession } from "@/lib/espace-admin";
import { messageErreurBase } from "@/lib/invitations";
import { createClient } from "@/lib/supabase/server";

export type ResultatRetrait = { ok: true; codeRevoque: boolean } | { ok: false; erreur: string };

const REFUS = "Action réservée aux admins du CSE.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** « Retirer du CSE », après confirmation ; revoquerId : code collectif à révoquer aussi. */
export async function retirerMembre(userId: string, revoquerId: string | null): Promise<ResultatRetrait> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!UUID.test(String(userId)) || (revoquerId !== null && !UUID.test(String(revoquerId)))) {
    return { ok: false, erreur: "Membre introuvable." };
  }
  const supabase = await createClient();

  // Le code à révoquer doit être un code collectif utilisé par CE membre (lu sous RLS, avant le retrait).
  if (revoquerId) {
    const { data, error } = await supabase
      .from("invitation_uses")
      .select("invitation_id, invitations!inner(max_uses)")
      .eq("org_id", session.membership.org_id)
      .eq("user_id", userId)
      .eq("invitation_id", revoquerId)
      .limit(1)
      .returns<{ invitation_id: string; invitations: { max_uses: number } }[]>();
    if (error || !data?.length || data[0].invitations.max_uses < 2) return { ok: false, erreur: "Code introuvable pour ce membre." };
  }

  const retrait = await supabase.rpc("remove_member", { p_user_id: userId });
  if (retrait.error) return { ok: false, erreur: messageErreurBase(retrait.error) };
  // Petites annonces (migration 29) : ses annonces sont parties avec son adhésion ; ses photos aussi.
  await retirerPhotosDuMembre(session.membership.org_id, userId);

  let codeRevoque = false;
  if (revoquerId) {
    const revocation = await supabase.rpc("revoke_invitation", { p_id: revoquerId });
    if (revocation.error) {
      refresh();
      return { ok: false, erreur: `Membre retiré, mais le code n'a pas pu être révoqué : ${messageErreurBase(revocation.error)}` };
    }
    codeRevoque = true;
  }
  refresh();
  return { ok: true, codeRevoque };
}
