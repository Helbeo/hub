"use server";

// Rubrique « Comptes rendus » (migration 33) : enregistrés par la base
// (reunions.save_minutes, delete_minutes : admin de son CSE, rubrique active, journalisé).
// Le PDF est déposé dans le bucket privé reunions-documents, dans le dossier du CSE, avant
// l'enregistrement ; l'ancien est supprimé une fois le compte rendu enregistré.
// Chaque action vérifie d'abord la session admin du CSE de l'adresse, puis la rubrique.
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DOCUMENT_MAX_LIBELLE, DOCUMENT_MAX_OCTETS, cheminDocument, documentDuCse, estPdf } from "@/lib/elections-regles";
import { getAdminSession } from "@/lib/espace-admin";
import { aujourdhuiParis, messageErreurBase } from "@/lib/invitations";
import { pdfActuel, rubriqueActive } from "@/lib/reunions";
import { BUCKET_COMPTES_RENDUS, validerCompteRendu } from "@/lib/reunions-regles";
import { createClient } from "@/lib/supabase/server";

export type ResultatCompteRendu = { ok: true } | { ok: false; erreur: string } | null;

const REFUS = "Action réservée aux admins du CSE.";
const INACTIVE = "La rubrique « Comptes rendus » n'est pas activée pour ce CSE.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Formulaire « Nouveau compte rendu » / « Modifier » (useActionState). */
export async function enregistrerCompteRendu(_precedent: ResultatCompteRendu, formData: FormData): Promise<ResultatCompteRendu> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await rubriqueActive())) return { ok: false, erreur: INACTIVE };
  const orgId = session.membership.org_id;

  const brut = formData.get("id");
  const id = typeof brut === "string" && brut !== "" ? brut : null;
  if (id !== null && !UUID.test(id)) return { ok: false, erreur: "Compte rendu introuvable." };

  // PDF actuel (modification) : gardé sauf si l'admin le retire ou le remplace.
  let avant: string | null = null;
  if (id) {
    const actuel = await pdfActuel(session, id);
    if (actuel === undefined) return { ok: false, erreur: "Compte rendu introuvable." };
    avant = actuel;
  }
  const fichier = formData.get("pdf");
  const nouveauFichier = fichier instanceof File && fichier.size > 0 ? fichier : null;
  const retirer = formData.get("retirer_pdf") === "on";
  const garde = retirer ? null : avant;

  const validation = validerCompteRendu(
    { titre: formData.get("titre"), date: formData.get("date"), type: formData.get("type"), resume: formData.get("resume") },
    Boolean(nouveauFichier || garde),
    aujourdhuiParis(new Date()),
  );
  if (!validation.ok) return { ok: false, erreur: validation.erreur };
  const v = validation.valeur;

  const supabase = await createClient();
  let nouveau: string | null = null;
  if (nouveauFichier) {
    if (nouveauFichier.size > DOCUMENT_MAX_OCTETS) return { ok: false, erreur: `Fichier trop lourd (${DOCUMENT_MAX_LIBELLE} au plus).` };
    const octets = new Uint8Array(await nouveauFichier.arrayBuffer());
    if (!estPdf(octets)) return { ok: false, erreur: "Le compte rendu doit être un fichier PDF." };
    nouveau = cheminDocument(orgId, crypto.randomUUID());
    const depot = await supabase.storage
      .from(BUCKET_COMPTES_RENDUS)
      .upload(nouveau, octets, { contentType: "application/pdf", upsert: false, cacheControl: "3600" });
    if (depot.error) return { ok: false, erreur: "Le fichier n'a pas pu être envoyé. Réessayez." };
  }
  const final = nouveau ?? garde;

  const { data, error } = await supabase.schema("reunions").rpc("save_minutes", {
    p_id: id,
    p_title: v.titre,
    p_meeting_date: v.date,
    p_kind: v.type,
    p_summary: v.resume,
    p_file_path: final,
  });
  if (error) {
    if (nouveau) await supabase.storage.from(BUCKET_COMPTES_RENDUS).remove([nouveau]);
    return { ok: false, erreur: messageErreurBase(error) };
  }
  const ancien = (data as { old_file_path?: string | null } | null)?.old_file_path ?? null;
  if (ancien && ancien !== final && documentDuCse(ancien, orgId)) {
    await supabase.storage.from(BUCKET_COMPTES_RENDUS).remove([ancien]);
  }

  if (!id) {
    revalidatePath("/", "layout");
    redirect("/admin/reunions");
  }
  refresh();
  return { ok: true };
}

/** « Supprimer le compte rendu », après confirmation : PDF compris. */
export async function supprimerCompteRendu(id: string): Promise<{ ok: false; erreur: string } | undefined> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await rubriqueActive())) return { ok: false, erreur: INACTIVE };
  if (!UUID.test(String(id))) return { ok: false, erreur: "Compte rendu introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase.schema("reunions").rpc("delete_minutes", { p_id: id });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  const chemin = (data as { file_path: string | null } | null)?.file_path ?? null;
  if (chemin && documentDuCse(chemin, session.membership.org_id)) {
    await supabase.storage.from(BUCKET_COMPTES_RENDUS).remove([chemin]);
  }
  revalidatePath("/", "layout");
  redirect("/admin/reunions");
}
