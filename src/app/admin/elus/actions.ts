"use server";

// Rubrique « Vos élus » (migration 31) : élus, commissions et contact du CSE, enregistrés
// par la base (elus.save_representative, delete_representative, save_commission,
// delete_commission, save_contact : admin de son CSE, rubrique active, journalisé).
// La photo d'un élu est déposée dans le bucket privé elus-photos, dans le dossier du CSE
// (politiques Storage : admins du CSE), avant l'enregistrement ; l'ancienne photo est
// supprimée une fois l'élu enregistré.
// Chaque action vérifie d'abord la session admin du CSE de l'adresse (une action est
// appelable sans passer par le layout de /admin), puis que la rubrique est active.
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { photoActuelle, rubriqueActive } from "@/lib/elus";
import { BUCKET_PHOTOS, photoDuCse, validerCommission, validerContact, validerElu } from "@/lib/elus-regles";
import { getAdminSession } from "@/lib/espace-admin";
import { IMAGE_MAX_OCTETS, TYPE_MIME, cheminImage, typeImage } from "@/lib/evenements-regles";
import { messageErreurBase } from "@/lib/invitations";
import { createClient } from "@/lib/supabase/server";

export type ResultatElus = { ok: true } | { ok: false; erreur: string } | null;

const REFUS = "Action réservée aux admins du CSE.";
const INACTIVE = "La rubrique « Vos élus » n'est pas activée pour ce CSE.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Identifiant facultatif du formulaire (modification) ; undefined s'il est mal formé. */
function idDuFormulaire(formData: FormData): string | null | undefined {
  const brut = formData.get("id");
  if (typeof brut !== "string" || brut === "") return null;
  return UUID.test(brut) ? brut : undefined;
}

/** Formulaire « Nouvel élu » / « Modifier » (useActionState). */
export async function enregistrerElu(_precedent: ResultatElus, formData: FormData): Promise<ResultatElus> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await rubriqueActive())) return { ok: false, erreur: INACTIVE };
  const orgId = session.membership.org_id;

  const id = idDuFormulaire(formData);
  if (id === undefined) return { ok: false, erreur: "Élu introuvable." };

  const validation = validerElu({
    nom: formData.get("nom"),
    mandat: formData.get("mandat"),
    fonction: formData.get("fonction"),
    college: formData.get("college"),
    syndicat: formData.get("syndicat"),
    poste: formData.get("poste"),
    email: formData.get("email"),
    telephone: formData.get("telephone"),
  });
  if (!validation.ok) return { ok: false, erreur: validation.erreur };
  const v = validation.valeur;

  // Photo actuelle (modification) : gardée sauf si l'admin la retire ou la remplace.
  let photoAvant: string | null = null;
  if (id) {
    const actuelle = await photoActuelle(session, id);
    if (actuelle === undefined) return { ok: false, erreur: "Élu introuvable." };
    photoAvant = actuelle;
  }

  const supabase = await createClient();

  // Nouvelle photo : contrôlée d'après son contenu, puis déposée dans le dossier du CSE.
  let nouvellePhoto: string | null = null;
  const fichier = formData.get("photo");
  if (fichier instanceof File && fichier.size > 0) {
    if (fichier.size > IMAGE_MAX_OCTETS) return { ok: false, erreur: "Photo trop lourde (3 Mo au plus)." };
    const octets = new Uint8Array(await fichier.arrayBuffer());
    const type = typeImage(octets);
    if (!type) return { ok: false, erreur: "Format de photo non pris en charge (JPEG, PNG ou WebP)." };
    nouvellePhoto = cheminImage(orgId, crypto.randomUUID(), type);
    const depot = await supabase.storage
      .from(BUCKET_PHOTOS)
      .upload(nouvellePhoto, octets, { contentType: TYPE_MIME[type], upsert: false, cacheControl: "3600" });
    if (depot.error) return { ok: false, erreur: "La photo n'a pas pu être envoyée. Réessayez." };
  }

  const retirerPhoto = formData.get("retirer_photo") === "on";
  const photoFinale = nouvellePhoto ?? (retirerPhoto ? null : photoAvant);

  const { data, error } = await supabase.schema("elus").rpc("save_representative", {
    p_id: id,
    p_full_name: v.nom,
    p_mandate: v.mandat,
    p_office: v.fonction,
    p_college: v.college,
    p_union_name: v.syndicat,
    p_job_title: v.poste,
    p_email: v.email,
    p_phone: v.telephone,
    p_photo_path: photoFinale,
  });
  if (error) {
    // Élu refusé : la photo déposée pour lui ne sert à rien.
    if (nouvellePhoto) await supabase.storage.from(BUCKET_PHOTOS).remove([nouvellePhoto]);
    return { ok: false, erreur: messageErreurBase(error) };
  }

  // Ancienne photo remplacée ou retirée : supprimée du bucket (sans bloquer si elle manque).
  const ancienne = (data as { old_photo_path?: string | null } | null)?.old_photo_path ?? null;
  if (ancienne && ancienne !== photoFinale && photoDuCse(ancienne, orgId)) {
    await supabase.storage.from(BUCKET_PHOTOS).remove([ancienne]);
  }

  // Création : retour à la liste, sans page gardée en cache dans le navigateur.
  if (!id) {
    revalidatePath("/", "layout");
    redirect("/admin/elus");
  }
  refresh();
  return { ok: true };
}

/** « Supprimer l'élu », après confirmation : sa photo et ses places en commission comprises. */
export async function supprimerElu(id: string): Promise<{ ok: false; erreur: string } | undefined> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await rubriqueActive())) return { ok: false, erreur: INACTIVE };
  if (!UUID.test(String(id))) return { ok: false, erreur: "Élu introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase.schema("elus").rpc("delete_representative", { p_id: id });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  const photo = (data as { photo_path?: string | null } | null)?.photo_path ?? null;
  if (photo && photoDuCse(photo, session.membership.org_id)) await supabase.storage.from(BUCKET_PHOTOS).remove([photo]);
  revalidatePath("/", "layout");
  redirect("/admin/elus");
}

/** Formulaire « Nouvelle commission » / « Modifier » (useActionState). */
export async function enregistrerCommission(_precedent: ResultatElus, formData: FormData): Promise<ResultatElus> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await rubriqueActive())) return { ok: false, erreur: INACTIVE };

  const id = idDuFormulaire(formData);
  if (id === undefined) return { ok: false, erreur: "Commission introuvable." };

  const validation = validerCommission({
    nom: formData.get("nom"),
    description: formData.get("description"),
    membres: formData.getAll("membres"),
    president: formData.get("president"),
  });
  if (!validation.ok) return { ok: false, erreur: validation.erreur };
  const v = validation.valeur;

  const supabase = await createClient();
  const { error } = await supabase.schema("elus").rpc("save_commission", {
    p_id: id,
    p_name: v.nom,
    p_description: v.description,
    p_members: v.membres,
    p_chair: v.president,
  });
  if (error) return { ok: false, erreur: messageErreurBase(error) };

  if (!id) {
    revalidatePath("/", "layout");
    redirect("/admin/elus");
  }
  refresh();
  return { ok: true };
}

/** « Supprimer la commission », après confirmation (les élus restent). */
export async function supprimerCommission(id: string): Promise<{ ok: false; erreur: string } | undefined> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await rubriqueActive())) return { ok: false, erreur: INACTIVE };
  if (!UUID.test(String(id))) return { ok: false, erreur: "Commission introuvable." };
  const supabase = await createClient();
  const { error } = await supabase.schema("elus").rpc("delete_commission", { p_id: id });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  revalidatePath("/", "layout");
  redirect("/admin/elus");
}

/** Formulaire « Contacter le CSE » de /admin/elus (useActionState). Tout vide : bloc retiré. */
export async function enregistrerContact(_precedent: ResultatElus, formData: FormData): Promise<ResultatElus> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await rubriqueActive())) return { ok: false, erreur: INACTIVE };

  const validation = validerContact({
    email: formData.get("email"),
    telephone: formData.get("telephone"),
    lieu: formData.get("lieu"),
    permanences: formData.get("permanences"),
  });
  if (!validation.ok) return { ok: false, erreur: validation.erreur };
  const v = validation.valeur;

  const supabase = await createClient();
  const { error } = await supabase.schema("elus").rpc("save_contact", {
    p_email: v.email,
    p_phone: v.phone,
    p_location: v.location,
    p_office_hours: v.office_hours,
  });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true };
}
