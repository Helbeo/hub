"use server";

// Rubrique « Vos droits » (migration 34) : fiches enregistrées par la base
// (droits.save_entry, delete_entry : admin de son CSE, rubrique active, journalisé).
// Le PDF est déposé dans le bucket privé droits-documents, dans le dossier du CSE, avant
// l'enregistrement ; l'ancien est supprimé une fois la fiche enregistrée.
// Chaque action vérifie d'abord la session admin du CSE de l'adresse, puis la rubrique.
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { pdfActuel, rubriqueActive } from "@/lib/droits";
import { BUCKET_DROITS, validerFiche } from "@/lib/droits-regles";
import { DOCUMENT_MAX_LIBELLE, DOCUMENT_MAX_OCTETS, cheminDocument, documentDuCse, estPdf } from "@/lib/elections-regles";
import { getAdminSession } from "@/lib/espace-admin";
import { messageErreurBase } from "@/lib/invitations";
import { createClient } from "@/lib/supabase/server";

export type ResultatFiche = { ok: true } | { ok: false; erreur: string } | null;

const REFUS = "Action réservée aux admins du CSE.";
const INACTIVE = "La rubrique « Vos droits » n'est pas activée pour ce CSE.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Formulaire « Nouvelle fiche » / « Modifier » (useActionState). */
export async function enregistrerFiche(_precedent: ResultatFiche, formData: FormData): Promise<ResultatFiche> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await rubriqueActive())) return { ok: false, erreur: INACTIVE };
  const orgId = session.membership.org_id;

  const brut = formData.get("id");
  const id = typeof brut === "string" && brut !== "" ? brut : null;
  if (id !== null && !UUID.test(id)) return { ok: false, erreur: "Fiche introuvable." };

  // PDF actuel (modification) : gardé sauf si l'admin le retire ou le remplace.
  let avant: string | null = null;
  if (id) {
    const actuel = await pdfActuel(session, id);
    if (actuel === undefined) return { ok: false, erreur: "Fiche introuvable." };
    avant = actuel;
  }
  const fichier = formData.get("pdf");
  const nouveauFichier = fichier instanceof File && fichier.size > 0 ? fichier : null;
  const garde = formData.get("retirer_pdf") === "on" ? null : avant;

  const validation = validerFiche(
    { theme: formData.get("theme"), question: formData.get("question"), reponse: formData.get("reponse") },
    Boolean(nouveauFichier || garde),
  );
  if (!validation.ok) return { ok: false, erreur: validation.erreur };
  const v = validation.valeur;

  const supabase = await createClient();
  let nouveau: string | null = null;
  if (nouveauFichier) {
    if (nouveauFichier.size > DOCUMENT_MAX_OCTETS) return { ok: false, erreur: `Fichier trop lourd (${DOCUMENT_MAX_LIBELLE} au plus).` };
    const octets = new Uint8Array(await nouveauFichier.arrayBuffer());
    if (!estPdf(octets)) return { ok: false, erreur: "Le document doit être un fichier PDF." };
    nouveau = cheminDocument(orgId, crypto.randomUUID());
    const depot = await supabase.storage
      .from(BUCKET_DROITS)
      .upload(nouveau, octets, { contentType: "application/pdf", upsert: false, cacheControl: "3600" });
    if (depot.error) return { ok: false, erreur: "Le fichier n'a pas pu être envoyé. Réessayez." };
  }
  const final = nouveau ?? garde;

  const { data, error } = await supabase.schema("droits").rpc("save_entry", {
    p_id: id,
    p_topic: v.theme,
    p_title: v.question,
    p_body: v.reponse,
    p_file_path: final,
  });
  if (error) {
    if (nouveau) await supabase.storage.from(BUCKET_DROITS).remove([nouveau]);
    return { ok: false, erreur: messageErreurBase(error) };
  }
  const ancien = (data as { old_file_path?: string | null } | null)?.old_file_path ?? null;
  if (ancien && ancien !== final && documentDuCse(ancien, orgId)) {
    await supabase.storage.from(BUCKET_DROITS).remove([ancien]);
  }

  if (!id) {
    revalidatePath("/", "layout");
    redirect("/admin/droits");
  }
  refresh();
  return { ok: true };
}

/** « Supprimer la fiche », après confirmation : PDF compris. */
export async function supprimerFiche(id: string): Promise<{ ok: false; erreur: string } | undefined> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await rubriqueActive())) return { ok: false, erreur: INACTIVE };
  if (!UUID.test(String(id))) return { ok: false, erreur: "Fiche introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase.schema("droits").rpc("delete_entry", { p_id: id });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  const chemin = (data as { file_path: string | null } | null)?.file_path ?? null;
  if (chemin && documentDuCse(chemin, session.membership.org_id)) {
    await supabase.storage.from(BUCKET_DROITS).remove([chemin]);
  }
  revalidatePath("/", "layout");
  redirect("/admin/droits");
}
