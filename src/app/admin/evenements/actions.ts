"use server";

// Événements du CSE (migration 20) : création, modification et suppression par la base
// (save_event, delete_event : admin de son CSE, journalisé). L'image est déposée dans le
// bucket privé event-images, dans le dossier du CSE (politiques Storage : admins du CSE),
// avant l'enregistrement ; l'ancienne image est supprimée une fois l'événement enregistré.
// Chaque action vérifie d'abord la session admin du CSE de l'adresse (une action est
// appelable sans passer par le layout de /admin).
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/espace-admin";
import {
  BUCKET_IMAGES,
  IMAGE_MAX_OCTETS,
  TYPE_MIME,
  cheminImage,
  imageDuCse,
  typeImage,
  validerEvenement,
} from "@/lib/evenements-regles";
import { messageErreurBase } from "@/lib/invitations";
import { createClient } from "@/lib/supabase/server";

export type ResultatEvenement = { ok: true } | { ok: false; erreur: string } | null;

const REFUS = "Action réservée aux admins du CSE.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Formulaire « Nouvel événement » / « Modifier » (useActionState). */
export async function enregistrerEvenement(_precedent: ResultatEvenement, formData: FormData): Promise<ResultatEvenement> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  const orgId = session.membership.org_id;

  const idBrut = formData.get("id");
  const id = typeof idBrut === "string" && idBrut !== "" ? idBrut : null;
  if (id !== null && !UUID.test(id)) return { ok: false, erreur: "Événement introuvable." };

  const validation = validerEvenement({
    titre: formData.get("titre"),
    date: formData.get("date"),
    heure: formData.get("heure"),
    lieu: formData.get("lieu"),
    description: formData.get("description"),
    inscriptions: formData.get("inscriptions"),
  });
  if (!validation.ok) return { ok: false, erreur: validation.erreur };
  const saisie = validation.valeur;

  const supabase = await createClient();

  // Image actuelle (modification) : gardée sauf si l'admin la retire ou la remplace.
  let imageActuelle: string | null = null;
  if (id) {
    const { data, error } = await supabase
      .from("events")
      .select("image_path")
      .eq("org_id", session.membership.org_id)
      .eq("id", id)
      .maybeSingle<{ image_path: string | null }>();
    if (error) return { ok: false, erreur: messageErreurBase(error) };
    if (!data) return { ok: false, erreur: "Événement introuvable." };
    imageActuelle = data.image_path;
  }

  // Nouvelle image : contrôlée d'après son contenu, puis déposée dans le dossier du CSE.
  let nouvelleImage: string | null = null;
  const fichier = formData.get("image");
  if (fichier instanceof File && fichier.size > 0) {
    if (fichier.size > IMAGE_MAX_OCTETS) return { ok: false, erreur: "Image trop lourde (3 Mo au plus)." };
    const octets = new Uint8Array(await fichier.arrayBuffer());
    const type = typeImage(octets);
    if (!type) return { ok: false, erreur: "Format d'image non pris en charge (JPEG, PNG ou WebP)." };
    nouvelleImage = cheminImage(orgId, crypto.randomUUID(), type);
    const depot = await supabase.storage
      .from(BUCKET_IMAGES)
      .upload(nouvelleImage, octets, { contentType: TYPE_MIME[type], upsert: false, cacheControl: "3600" });
    if (depot.error) return { ok: false, erreur: "L'image n'a pas pu être envoyée. Réessayez." };
  }

  const retirerImage = formData.get("retirer_image") === "on";
  const imageFinale = nouvelleImage ?? (retirerImage ? null : imageActuelle);

  const { data, error } = await supabase.rpc("save_event", {
    p_id: id,
    p_title: saisie.titre,
    p_date: saisie.date,
    p_time: saisie.heure,
    p_location: saisie.lieu,
    p_description: saisie.description,
    p_registrations_open: saisie.inscriptions,
    p_image_path: imageFinale,
  });
  if (error) {
    // Événement refusé : l'image déposée pour lui ne sert à rien.
    if (nouvelleImage) await supabase.storage.from(BUCKET_IMAGES).remove([nouvelleImage]);
    return { ok: false, erreur: messageErreurBase(error) };
  }

  // Ancienne image remplacée ou retirée : supprimée du bucket (sans bloquer si elle manque).
  const ancienne = (data as { old_image_path?: string | null } | null)?.old_image_path ?? null;
  if (ancienne && ancienne !== imageFinale && imageDuCse(ancienne, orgId)) {
    await supabase.storage.from(BUCKET_IMAGES).remove([ancienne]);
  }

  // Création : retour à la liste, sans page gardée en cache dans le navigateur (liste, accueil).
  if (!id) {
    revalidatePath("/", "layout");
    redirect("/admin/evenements");
  }
  refresh();
  return { ok: true };
}

/** « Supprimer l'événement », après confirmation : inscriptions et image comprises. */
export async function supprimerEvenement(id: string): Promise<{ ok: false; erreur: string } | undefined> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!UUID.test(String(id))) return { ok: false, erreur: "Événement introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_event", { p_id: id });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  const image = (data as { image_path?: string | null } | null)?.image_path ?? null;
  if (image && imageDuCse(image, session.membership.org_id)) await supabase.storage.from(BUCKET_IMAGES).remove([image]);
  // Retour à la liste, sans page gardée en cache dans le navigateur (liste, accueil).
  revalidatePath("/", "layout");
  redirect("/admin/evenements");
}
