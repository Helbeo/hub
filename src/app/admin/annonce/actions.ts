"use server";

// Annonce du CSE (migration 19) : publiée, remplacée ou effacée par la base
// (set_announcement : admin de son CSE, 500 caractères au plus, journalisé).
// L'action vérifie d'abord la session admin du CSE de l'adresse (une action est
// appelable sans passer par le layout de /admin).
import { refresh } from "next/cache";
import { validerAnnonce } from "@/lib/annonce-regles";
import { getAdminSession } from "@/lib/espace-admin";
import { messageErreurBase } from "@/lib/invitations";
import { createClient } from "@/lib/supabase/server";

export type ResultatAnnonce = { ok: true; publiee: boolean } | { ok: false; erreur: string } | null;

/** Formulaire « Message du CSE » (useActionState) : bouton « Publier » ou « Retirer ». */
export async function enregistrerAnnonce(_precedent: ResultatAnnonce, formData: FormData): Promise<ResultatAnnonce> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: "Action réservée aux admins du CSE." };

  const retirer = formData.get("intention") === "retirer";
  const validation = validerAnnonce(retirer ? "" : formData.get("message"));
  if (!validation.ok) return { ok: false, erreur: validation.erreur };
  if (!retirer && validation.message === "") return { ok: false, erreur: "Écrivez un message, ou retirez celui en cours." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_announcement", { p_message: validation.message });
  if (error) return { ok: false, erreur: messageErreurBase(error) };

  refresh();
  return { ok: true, publiee: !retirer };
}
