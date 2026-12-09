"use server";

// Gestion des sondages (migration 28) : création, modification, clôture, réouverture et
// suppression par la base (save_poll, set_poll_closed, delete_poll : admin de son CSE,
// module actif, journalisé). Chaque action vérifie d'abord la garde du module puis le rôle
// admin (une action est appelable sans passer par le layout).
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getModuleSession } from "@/lib/modules";
import { estAdminDuCse } from "@/lib/session-state";
import { estUuid } from "@/lib/sondages";
import { CHOIX_MAX_NB, messageErreur, validerSondage } from "@/lib/sondages-regles";
import { createClient } from "@/lib/supabase/server";

export type ResultatSondage = { ok: true } | { ok: false; erreur: string } | null;

const REFUS = "Action réservée aux admins du CSE.";

/** Formulaire « Nouveau sondage » / « Modifier » (useActionState). */
export async function enregistrerSondage(_precedent: ResultatSondage, formData: FormData): Promise<ResultatSondage> {
  const session = await getModuleSession("sondages");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminDuCse(session)) return { ok: false, erreur: REFUS };

  const idBrut = formData.get("id");
  const id = typeof idBrut === "string" && idBrut !== "" ? idBrut : null;
  if (id !== null && !estUuid(id)) return { ok: false, erreur: "Sondage introuvable." };

  const validation = validerSondage({
    question: formData.get("question"),
    description: formData.get("description"),
    choix: formData.getAll("choix").slice(0, CHOIX_MAX_NB + 5),
    multiple: formData.get("multiple"),
    resultats: formData.get("resultats"),
    finLe: formData.get("fin"),
  });
  if (!validation.ok) return { ok: false, erreur: validation.erreur };
  const s = validation.valeur;

  const supabase = await createClient();
  const { data, error } = await supabase.schema("sondages").rpc("save_poll", {
    p_id: id,
    p_question: s.question,
    p_description: s.description,
    p_options: s.choix,
    p_multiple: s.multiple,
    p_results_visibility: s.resultats,
    p_closes_on: s.finLe,
  });
  if (error) return { ok: false, erreur: messageErreur(error) };

  // Création : vers la page du sondage, sans page gardée en cache dans le navigateur.
  if (!id) {
    const nouveau = (data as { id?: string } | null)?.id;
    revalidatePath("/sondages", "layout");
    redirect(nouveau && estUuid(nouveau) ? `/sondages/admin/${nouveau}` : "/sondages/admin");
  }
  refresh();
  return { ok: true };
}

/** « Clore le sondage » / « Rouvrir le sondage ». */
export async function changerCloture(id: string, clos: boolean): Promise<{ ok: true } | { ok: false; erreur: string }> {
  const session = await getModuleSession("sondages");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminDuCse(session)) return { ok: false, erreur: REFUS };
  if (!estUuid(id) || typeof clos !== "boolean") return { ok: false, erreur: "Sondage introuvable." };
  const supabase = await createClient();
  const { error } = await supabase.schema("sondages").rpc("set_poll_closed", { p_id: id, p_closed: clos });
  if (error) return { ok: false, erreur: messageErreur(error) };
  refresh();
  return { ok: true };
}

/** « Supprimer le sondage », après confirmation : choix et votes compris. */
export async function supprimerSondage(id: string): Promise<{ ok: false; erreur: string } | undefined> {
  const session = await getModuleSession("sondages");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminDuCse(session)) return { ok: false, erreur: REFUS };
  if (!estUuid(id)) return { ok: false, erreur: "Sondage introuvable." };
  const supabase = await createClient();
  const { error } = await supabase.schema("sondages").rpc("delete_poll", { p_id: id });
  if (error) return { ok: false, erreur: messageErreur(error) };
  revalidatePath("/sondages", "layout");
  redirect("/sondages/admin");
}
