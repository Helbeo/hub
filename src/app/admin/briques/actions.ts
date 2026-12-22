"use server";

// Briques du CSE (migration 43) : l'admin affiche ou masque une brique que la plateforme lui
// a ouverte (set_module_visible : admin de son CSE, brique ouverte seulement, journalisé).
// L'action vérifie d'abord la session admin du CSE de l'adresse (une action est
// appelable sans passer par le layout de /admin).
import { refresh } from "next/cache";
import { getAdminSession } from "@/lib/espace-admin";
import { messageErreurBase } from "@/lib/invitations";
import { createClient } from "@/lib/supabase/server";

export type ResultatBrique = { ok: true } | { ok: false; erreur: string } | null;

/** Bouton « Masquer » ou « Afficher » d'une brique (useActionState). */
export async function changerBrique(_precedent: ResultatBrique, formData: FormData): Promise<ResultatBrique> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: "Action réservée aux admins." };

  const { error } = await (await createClient()).rpc("set_module_visible", {
    p_module: String(formData.get("module") ?? ""),
    p_visible: formData.get("visible") === "oui",
  });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true };
}
