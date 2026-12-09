"use server";

// Vote d'un salarié (migration 28) : sondages.vote avec la session du compte (rôle
// authenticated). La base fait tous les contrôles (CSE, module, sondage ouvert, choix de CE
// sondage, un seul choix sauf « plusieurs réponses ») ; on renvoie son message s'il refuse.
import { refresh } from "next/cache";
import { getModuleSession } from "@/lib/modules";
import { estUuid } from "@/lib/sondages";
import { CHOIX_MAX_NB, messageErreur } from "@/lib/sondages-regles";
import { createClient } from "@/lib/supabase/server";

export type ResultatVote = { ok: true } | { ok: false; erreur: string };

/** Voter (ou retirer son vote avec une liste vide). */
export async function voter(sondageId: string, choix: string[]): Promise<ResultatVote> {
  const session = await getModuleSession("sondages");
  if (!session) return { ok: false, erreur: messageErreur(undefined) };
  if (!estUuid(sondageId) || !Array.isArray(choix) || choix.length > CHOIX_MAX_NB || !choix.every(estUuid)) {
    return { ok: false, erreur: "Choix introuvable." };
  }
  const supabase = await createClient();
  const { error } = await supabase.schema("sondages").rpc("vote", { p_poll_id: sondageId, p_option_ids: choix });
  if (error) return { ok: false, erreur: messageErreur(error) };
  refresh();
  return { ok: true };
}
