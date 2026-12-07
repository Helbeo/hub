"use server";

// PRONOS (P4a) : enregistrer un pronostic. Seule écriture d'un salarié, par la base
// (pronos.save_prediction) qui vérifie tout de nouveau : CSE, module actif,
// verrouillage à l'horloge du serveur, règlement accepté, exclusion.
// L'action vérifie d'abord la session du module (appelable sans passer par la page).
import { refresh } from "next/cache";
import { getModuleSession } from "@/lib/modules";
import { messageErreurBase } from "@/lib/invitations";
import { ACCEPTATION_REQUISE, parametresSaisie, type EntreeProno } from "@/lib/pronos-regles";
import { createClient } from "@/lib/supabase/server";

export type ResultatProno = { ok: true } | { ok: false; erreur: string; reglementRequis: boolean };

export async function enregistrerProno(entree: EntreeProno): Promise<ResultatProno> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: "Module indisponible.", reglementRequis: false };

  const saisie = parametresSaisie(entree);
  if (!saisie.ok) return { ok: false, erreur: saisie.erreur, reglementRequis: false };

  const supabase = await createClient();
  const { error } = await supabase.schema("pronos").rpc("save_prediction", saisie.params);
  if (error) {
    const erreur = messageErreurBase(error);
    return { ok: false, erreur, reglementRequis: erreur === ACCEPTATION_REQUISE };
  }
  refresh();
  return { ok: true };
}
