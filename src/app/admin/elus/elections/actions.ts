"use server";

// Élections et candidats (migration 30, rubrique « Vos élus ») : enregistrés par la base
// (elus.save_election, delete_election, save_candidate_list, delete_candidate_list : admin
// de son CSE, rubrique active, journalisé). La profession de foi (PDF) d'une liste est
// déposée dans le bucket privé elus-documents, dans le dossier du CSE, avant
// l'enregistrement ; l'ancienne est supprimée une fois la liste enregistrée.
// Chaque action vérifie d'abord la session admin du CSE de l'adresse, puis la rubrique.
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { professionDeFoiActuelle, rubriqueActive } from "@/lib/elus";
import { BUCKET_DOCUMENTS, DOCUMENT_MAX_LIBELLE, DOCUMENT_MAX_OCTETS, cheminDocument, documentDuCse, estPdf, validerElection, validerListe } from "@/lib/elections-regles";
import { getAdminSession } from "@/lib/espace-admin";
import { messageErreurBase } from "@/lib/invitations";
import { createClient } from "@/lib/supabase/server";

export type ResultatElection = { ok: true } | { ok: false; erreur: string } | null;

const REFUS = "Action réservée aux admins du CSE.";
const INACTIVE = "La rubrique « Vos élus » n'est pas activée pour ce CSE.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Identifiant facultatif du formulaire ; undefined s'il est mal formé. */
function idDe(formData: FormData, cle: string): string | null | undefined {
  const brut = formData.get(cle);
  if (typeof brut !== "string" || brut === "") return null;
  return UUID.test(brut) ? brut : undefined;
}

/** Formulaire « Nouvelle élection » / « Modifier » (useActionState). */
export async function enregistrerElection(_precedent: ResultatElection, formData: FormData): Promise<ResultatElection> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await rubriqueActive())) return { ok: false, erreur: INACTIVE };

  const id = idDe(formData, "id");
  if (id === undefined) return { ok: false, erreur: "Élection introuvable." };
  const validation = validerElection({
    titre: formData.get("titre"),
    premierTour: formData.get("premier_tour"),
    secondTour: formData.get("second_tour"),
    modalites: formData.get("modalites"),
    lien: formData.get("lien"),
  });
  if (!validation.ok) return { ok: false, erreur: validation.erreur };
  const v = validation.valeur;

  const supabase = await createClient();
  const { data, error } = await supabase.schema("elus").rpc("save_election", {
    p_id: id,
    p_title: v.titre,
    p_first_round: v.premierTour,
    p_second_round: v.secondTour,
    p_description: v.modalites,
    p_url: v.lien,
  });
  if (error) return { ok: false, erreur: messageErreurBase(error) };

  // Création : vers la page de l'élection, pour y ajouter les listes.
  if (!id) {
    revalidatePath("/", "layout");
    redirect(`/admin/elus/elections/${(data as { id: string }).id}`);
  }
  refresh();
  return { ok: true };
}

/** « Supprimer l'élection », après confirmation : listes, candidats et professions de foi compris. */
export async function supprimerElection(id: string): Promise<{ ok: false; erreur: string } | undefined> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await rubriqueActive())) return { ok: false, erreur: INACTIVE };
  if (!UUID.test(String(id))) return { ok: false, erreur: "Élection introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase.schema("elus").rpc("delete_election", { p_id: id });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  const fichiers = ((data as { files?: string[] } | null)?.files ?? []).filter((f) => documentDuCse(f, session.membership.org_id));
  if (fichiers.length) await supabase.storage.from(BUCKET_DOCUMENTS).remove(fichiers);
  revalidatePath("/", "layout");
  redirect("/admin/elus");
}

/** Formulaire « Nouvelle liste » / « Modifier » d'une élection (useActionState). */
export async function enregistrerListe(_precedent: ResultatElection, formData: FormData): Promise<ResultatElection> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await rubriqueActive())) return { ok: false, erreur: INACTIVE };
  const orgId = session.membership.org_id;

  const id = idDe(formData, "id");
  const electionId = idDe(formData, "election_id");
  if (id === undefined) return { ok: false, erreur: "Liste introuvable." };
  if (!electionId) return { ok: false, erreur: "Élection introuvable." };

  const validation = validerListe({
    nom: formData.get("nom"),
    college: formData.get("college"),
    titulaires: formData.get("titulaires"),
    suppleants: formData.get("suppleants"),
  });
  if (!validation.ok) return { ok: false, erreur: validation.erreur };
  const v = validation.valeur;

  // Profession de foi actuelle (modification) : gardée sauf si l'admin la retire ou la remplace.
  let avant: string | null = null;
  if (id) {
    const actuelle = await professionDeFoiActuelle(session, id);
    if (actuelle === undefined) return { ok: false, erreur: "Liste introuvable." };
    avant = actuelle;
  }

  const supabase = await createClient();
  let nouveau: string | null = null;
  const fichier = formData.get("profession_de_foi");
  if (fichier instanceof File && fichier.size > 0) {
    if (fichier.size > DOCUMENT_MAX_OCTETS) return { ok: false, erreur: `Fichier trop lourd (${DOCUMENT_MAX_LIBELLE} au plus).` };
    const octets = new Uint8Array(await fichier.arrayBuffer());
    if (!estPdf(octets)) return { ok: false, erreur: "La profession de foi doit être un fichier PDF." };
    nouveau = cheminDocument(orgId, crypto.randomUUID());
    const depot = await supabase.storage
      .from(BUCKET_DOCUMENTS)
      .upload(nouveau, octets, { contentType: "application/pdf", upsert: false, cacheControl: "3600" });
    if (depot.error) return { ok: false, erreur: "Le fichier n'a pas pu être envoyé. Réessayez." };
  }
  const retirer = formData.get("retirer_profession_de_foi") === "on";
  const final = nouveau ?? (retirer ? null : avant);

  const { data, error } = await supabase.schema("elus").rpc("save_candidate_list", {
    p_id: id,
    p_election_id: electionId,
    p_name: v.nom,
    p_college: v.college,
    p_candidates: v.candidats,
    p_manifesto_path: final,
  });
  if (error) {
    if (nouveau) await supabase.storage.from(BUCKET_DOCUMENTS).remove([nouveau]);
    return { ok: false, erreur: messageErreurBase(error) };
  }
  const ancienne = (data as { old_manifesto_path?: string | null } | null)?.old_manifesto_path ?? null;
  if (ancienne && ancienne !== final && documentDuCse(ancienne, orgId)) {
    await supabase.storage.from(BUCKET_DOCUMENTS).remove([ancienne]);
  }

  if (!id) {
    revalidatePath("/", "layout");
    redirect(`/admin/elus/elections/${electionId}`);
  }
  refresh();
  return { ok: true };
}

/** « Supprimer la liste », après confirmation : candidats et profession de foi compris. */
export async function supprimerListe(id: string): Promise<{ ok: false; erreur: string } | undefined> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!(await rubriqueActive())) return { ok: false, erreur: INACTIVE };
  if (!UUID.test(String(id))) return { ok: false, erreur: "Liste introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase.schema("elus").rpc("delete_candidate_list", { p_id: id });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  const r = data as { election_id: string; manifesto_path: string | null };
  if (r.manifesto_path && documentDuCse(r.manifesto_path, session.membership.org_id)) {
    await supabase.storage.from(BUCKET_DOCUMENTS).remove([r.manifesto_path]);
  }
  revalidatePath("/", "layout");
  redirect(`/admin/elus/elections/${r.election_id}`);
}
