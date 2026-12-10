"use server";

// Petites annonces (migration 29) : actions des membres, avec la session du compte (rôle
// authenticated). La base fait tous les contrôles (CSE, module, auteur, photos de son
// dossier, admin pour la modération) ; on renvoie son message si elle refuse.
// Photos : déposées par le membre dans SON dossier du bucket annonces-photos dès qu'il les
// choisit (ou à l'import), puis référencées par l'annonce ; les photos retirées sont
// supprimées du bucket, les photos jamais publiées sont retirées par le ménage.
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getModuleSession } from "@/lib/modules";
import {
  deposerPhoto,
  importerPhoto,
  lireAnnonceEnLigne,
  menagePhotos,
  retirerPhotos,
  urlsPhotos,
} from "@/lib/annonces";
import { NOMS_SITES } from "@/lib/annonces-import-regles";
import {
  PHOTOS_MAX,
  PHOTO_MAX_OCTETS,
  estEtat,
  estUuid,
  messageErreur,
  photoDuMembre,
  prixPourChamp,
  validerAnnonce,
  type Etat,
} from "@/lib/annonces-regles";
import { createClient } from "@/lib/supabase/server";

const REFUS = "Action réservée aux membres du CSE.";

export type PhotoDeposee = { chemin: string; url: string };
export type ResultatPhoto = { ok: true; photo: PhotoDeposee } | { ok: false; erreur: string };

/** Ajoute une photo (déjà réduite dans le navigateur) au dossier du membre. */
export async function deposerUnePhoto(formData: FormData): Promise<ResultatPhoto> {
  const session = await getModuleSession("annonces");
  if (!session) return { ok: false, erreur: REFUS };
  const fichier = formData.get("photo");
  if (!(fichier instanceof File) || fichier.size === 0) return { ok: false, erreur: "Choisissez une photo." };
  if (fichier.size > PHOTO_MAX_OCTETS) return { ok: false, erreur: "Photo trop lourde (5 Mo au plus)." };
  const chemin = await deposerPhoto(session, new Uint8Array(await fichier.arrayBuffer()));
  if (!chemin) return { ok: false, erreur: "Format de photo non pris en charge (JPEG, PNG ou WebP)." };
  const url = (await urlsPhotos(session.membership.org_id, [chemin])).get(chemin) ?? "";
  return { ok: true, photo: { chemin, url } };
}

export type ValeursImportees = {
  titre: string;
  description: string;
  prix: string;
  lien: string;
  photos: PhotoDeposee[];
};
export type ResultatImport =
  | { ok: true; valeurs: ValeursImportees; message: string; complet: boolean }
  | { ok: false; erreur: string };

/**
 * « Récupérer l'annonce » : lit l'annonce en ligne (titre, description, prix, photos) et
 * dépose ses photos dans le dossier du membre. Toujours un formulaire pré-rempli à vérifier ;
 * si le site bloque la lecture, le lien est gardé et le membre complète à la main.
 */
export async function importerDepuisLien(lien: string): Promise<ResultatImport> {
  const session = await getModuleSession("annonces");
  if (!session) return { ok: false, erreur: REFUS };
  const lu = await lireAnnonceEnLigne(lien);
  if (!lu.ok) return lu;
  const a = lu.valeur;

  const chemins = (await Promise.all(a.photos.slice(0, PHOTOS_MAX).map((p) => importerPhoto(session, p)))).filter(
    (c): c is string => c !== null,
  );
  const urls = await urlsPhotos(session.membership.org_id, chemins);
  const valeurs: ValeursImportees = {
    titre: a.titre ?? "",
    description: a.description ?? "",
    prix: prixPourChamp(a.prixCentimes),
    lien: a.lien,
    photos: chemins.map((chemin) => ({ chemin, url: urls.get(chemin) ?? "" })),
  };

  const site = NOMS_SITES[a.site];
  const manque = [
    !valeurs.titre && "le titre",
    !valeurs.prix && "le prix",
    !valeurs.description && "la description",
    valeurs.photos.length === 0 && "les photos",
  ].filter((x): x is string => typeof x === "string");
  const complet = a.lue && manque.length === 0;
  const message = !a.lue
    ? `${site === "ce site" ? "Ce site" : site} n'a pas laissé lire l'annonce automatiquement. Le lien est gardé : complétez la fiche ci-dessous${valeurs.titre ? " (titre deviné d'après le lien)" : ""}.`
    : complet
      ? `Annonce récupérée depuis ${site}. Vérifiez les informations avant de publier.`
      : `Annonce récupérée en partie depuis ${site} : ajoutez ${manque.join(", ").replace(/, ([^,]*)$/, " et $1")}.`;
  return { ok: true, valeurs, message, complet };
}

export type ResultatAnnonce = { ok: false; erreur: string } | null;

/** Formulaire « Publier » / « Enregistrer les modifications » (useActionState). */
export async function enregistrerAnnonce(_precedent: ResultatAnnonce, formData: FormData): Promise<ResultatAnnonce> {
  const session = await getModuleSession("annonces");
  if (!session) return { ok: false, erreur: REFUS };
  const { org_id: orgId, user_id: userId } = session.membership;

  const idBrut = formData.get("id");
  const id = typeof idBrut === "string" && idBrut !== "" ? idBrut : null;
  if (id !== null && !estUuid(id)) return { ok: false, erreur: "Annonce introuvable." };

  const validation = validerAnnonce({
    titre: formData.get("titre"),
    description: formData.get("description"),
    prix: formData.get("prix"),
    categorie: formData.get("categorie"),
    lieu: formData.get("lieu"),
    contact: formData.get("contact"),
    lien: formData.get("lien"),
    photos: formData.getAll("photo"),
  });
  if (!validation.ok) return validation;
  const s = validation.valeur;
  if (!s.photos.every((p) => photoDuMembre(p, orgId, userId))) return { ok: false, erreur: "Photo invalide." };

  const supabase = await createClient();
  const { data, error } = await supabase.schema("annonces").rpc("save_listing", {
    p_id: id,
    p_title: s.titre,
    p_description: s.description,
    p_price_cents: s.prixCentimes,
    p_category: s.categorie,
    p_location: s.lieu,
    p_contact: s.contact,
    p_source_url: s.lienOrigine,
    p_photos: s.photos,
  });
  if (error) return { ok: false, erreur: messageErreur(error) };
  const r = data as { id: string; removed_photos?: unknown[] };
  await retirerPhotos(orgId, (r.removed_photos ?? []).filter((p) => photoDuMembre(p, orgId, userId)));
  await menagePhotos(session);

  revalidatePath("/annonces", "layout");
  redirect(`/annonces/${r.id}`);
}

export type ResultatAction = { ok: true } | { ok: false; erreur: string };

/** « Marquer réservée » / « Marquer vendue » / « Remettre en vente ». */
export async function changerEtat(id: string, etat: Etat): Promise<ResultatAction> {
  const session = await getModuleSession("annonces");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estUuid(id) || !estEtat(etat)) return { ok: false, erreur: "Annonce introuvable." };
  const supabase = await createClient();
  const { error } = await supabase.schema("annonces").rpc("set_status", { p_id: id, p_status: etat });
  if (error) return { ok: false, erreur: messageErreur(error) };
  refresh();
  return { ok: true };
}

export type ResultatSuppression = { ok: false; erreur: string } | undefined;

/**
 * « Supprimer l'annonce », après confirmation : l'auteur (retour à sa vitrine), ou un admin
 * (modération, journalisée ; retour au mur).
 */
export async function supprimerAnnonce(id: string): Promise<ResultatSuppression> {
  const session = await getModuleSession("annonces");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estUuid(id)) return { ok: false, erreur: "Annonce introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase.schema("annonces").rpc("delete_listing", { p_id: id });
  if (error) return { ok: false, erreur: messageErreur(error) };
  const r = data as { photos?: unknown[]; mine?: boolean } | null;
  await retirerPhotos(session.membership.org_id, r?.photos ?? []);
  revalidatePath("/annonces", "layout");
  redirect(r?.mine ? `/annonces/vitrine/${session.membership.user_id}` : "/annonces");
}
