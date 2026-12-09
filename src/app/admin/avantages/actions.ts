"use server";

// Brique « Mes avantages » (migration 26) : création, modification et suppression par la base
// (avantages.save_offer, avantages.delete_offer : admin de son CSE, brique active, journalisé).
// Chaque action vérifie d'abord la session admin du CSE de l'adresse (une action est
// appelable sans passer par le layout de /admin), puis que la brique est active.
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { briqueActive } from "@/lib/avantages";
import { validerAvantage } from "@/lib/avantages-regles";
import { getAdminSession } from "@/lib/espace-admin";
import { messageErreurBase } from "@/lib/invitations";
import { createClient } from "@/lib/supabase/server";

export type ResultatAvantage = { ok: true } | { ok: false; erreur: string } | null;

const REFUS = "Action réservée aux admins du CSE.";
const INACTIVE = "La brique « Mes avantages » n'est pas activée pour ce CSE.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Formulaire « Nouvel avantage » / « Modifier » (useActionState). */
export async function enregistrerAvantage(_precedent: ResultatAvantage, formData: FormData): Promise<ResultatAvantage> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await briqueActive())) return { ok: false, erreur: INACTIVE };

  const idBrut = formData.get("id");
  const id = typeof idBrut === "string" && idBrut !== "" ? idBrut : null;
  if (id !== null && !UUID.test(id)) return { ok: false, erreur: "Avantage introuvable." };

  const validation = validerAvantage({
    titre: formData.get("titre"),
    categorie: formData.get("categorie"),
    description: formData.get("description"),
    code: formData.get("code"),
    lien: formData.get("lien"),
    finLe: formData.get("fin"),
  });
  if (!validation.ok) return { ok: false, erreur: validation.erreur };
  const v = validation.valeur;

  const supabase = await createClient();
  const { error } = await supabase.schema("avantages").rpc("save_offer", {
    p_id: id,
    p_title: v.titre,
    p_category: v.categorie,
    p_description: v.description,
    p_promo_code: v.code,
    p_url: v.lien,
    p_valid_until: v.finLe,
  });
  if (error) return { ok: false, erreur: messageErreurBase(error) };

  // Création : retour à la liste, sans page gardée en cache dans le navigateur (liste, accueil).
  if (!id) {
    revalidatePath("/", "layout");
    redirect("/admin/avantages");
  }
  refresh();
  return { ok: true };
}

/** « Supprimer l'avantage », après confirmation. */
export async function supprimerAvantage(id: string): Promise<{ ok: false; erreur: string } | undefined> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await briqueActive())) return { ok: false, erreur: INACTIVE };
  if (!UUID.test(String(id))) return { ok: false, erreur: "Avantage introuvable." };
  const supabase = await createClient();
  const { error } = await supabase.schema("avantages").rpc("delete_offer", { p_id: id });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  revalidatePath("/", "layout");
  redirect("/admin/avantages");
}
