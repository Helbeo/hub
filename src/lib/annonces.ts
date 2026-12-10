// Petites annonces (migration 29) : lectures et photos, côté serveur, après la garde du
// module. Les annonces passent par les fonctions de la base (list_listings, get_listing :
// elles vérifient le CSE et le module) : aucune lecture directe de table ici.
// Photos : bucket privé annonces-photos, URL signées valables une heure, seulement pour des
// chemins rangés dans le dossier du CSE.
import "server-only";
import type { Session } from "@/lib/session";
import {
  BUCKET_PHOTOS,
  PHOTO_MAX_OCTETS,
  TYPE_MIME,
  cheminPhoto,
  estUuid,
  lireAnnonce,
  lireMur,
  photoDuCse,
  photoDuMembre,
  typeImage,
  type Annonce,
  type Mur,
} from "@/lib/annonces-regles";
import {
  analyserLien,
  extraireAnnonce,
  pageBloquee,
  titreDepuisLien,
  type AnnonceImportee,
  type Site,
} from "@/lib/annonces-import-regles";
import { lireSurLeWeb } from "@/lib/annonces-web";
import { createClient } from "@/lib/supabase/server";

type SessionOk = Extract<Session, { kind: "ok" }>;

const DUREE_URL_S = 60 * 60;
/** Taille maximale d'une page d'annonce lue (les pages Leboncoin dépassent 1 Mo). */
const PAGE_MAX_OCTETS = 4 * 1024 * 1024;
/** Une photo déposée mais jamais publiée (formulaire abandonné) est retirée après ce délai. */
const ORPHELINE_APRES_MS = 6 * 60 * 60 * 1000;

/** Mur du CSE (vendeur null) ou vitrine d'un membre ; null si la vitrine est introuvable. */
export async function lireMurDuCse(vendeur: string | null): Promise<Mur | null> {
  if (vendeur !== null && !estUuid(vendeur)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.schema("annonces").rpc("list_listings", { p_seller: vendeur });
  if (error) {
    if (error.code === "P0001") return null; // « Vitrine introuvable. »
    throw new Error(error.message);
  }
  const mur = lireMur(data);
  if (!mur) throw new Error("Réponse inattendue de list_listings.");
  return mur;
}

/** Une annonce du CSE, ou null (inconnue, d'un autre CSE). */
export async function lireUneAnnonce(id: string): Promise<{ annonce: Annonce; estAdmin: boolean } | null> {
  if (!estUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.schema("annonces").rpc("get_listing", { p_id: id });
  if (error) {
    if (error.code === "P0001") return null; // « Annonce introuvable. »
    throw new Error(error.message);
  }
  const annonce = lireAnnonce(data);
  if (!annonce) throw new Error("Réponse inattendue de get_listing.");
  return { annonce, estAdmin: (data as { is_admin?: unknown }).is_admin === true };
}

/** URL signées des photos du CSE (chemin → URL), en une requête. */
export async function urlsPhotos(orgId: string, chemins: readonly string[]): Promise<Map<string, string>> {
  const valides = [...new Set(chemins.filter((c) => photoDuCse(c, orgId)))];
  const urls = new Map<string, string>();
  if (!valides.length) return urls;
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(BUCKET_PHOTOS).createSignedUrls(valides, DUREE_URL_S);
  // Photo absente ou illisible : la carte s'affiche sans photo.
  if (error) return urls;
  for (const u of data ?? []) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
  return urls;
}

/**
 * Dépose une photo (contrôlée d'après son contenu) dans le dossier du membre, avec SA session
 * (politiques Storage : son propre dossier). Renvoie le chemin, ou null si refusée.
 */
export async function deposerPhoto(session: SessionOk, octets: Uint8Array): Promise<string | null> {
  if (octets.length === 0 || octets.length > PHOTO_MAX_OCTETS) return null;
  const type = typeImage(octets);
  if (!type) return null;
  const chemin = cheminPhoto(session.membership.org_id, session.membership.user_id, crypto.randomUUID(), type);
  const supabase = await createClient();
  const { error } = await supabase.storage
    .from(BUCKET_PHOTOS)
    .upload(chemin, octets, { contentType: TYPE_MIME[type], upsert: false, cacheControl: "3600" });
  return error ? null : chemin;
}

/** Récupère une photo d'une annonce en ligne et la dépose dans le dossier du membre. */
export async function importerPhoto(session: SessionOk, adresse: string): Promise<string | null> {
  const lien = analyserLien(adresse);
  if (!lien.ok) return null;
  try {
    const r = await lireSurLeWeb(lien.valeur.url, "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.5", PHOTO_MAX_OCTETS);
    if (r.statut !== 200) return null;
    return await deposerPhoto(session, r.octets);
  } catch {
    return null;
  }
}

/** Retire des photos du bucket (sans bloquer si elles manquent) ; seulement celles du CSE. */
export async function retirerPhotos(orgId: string, chemins: readonly unknown[]): Promise<void> {
  const valides = chemins.filter((c): c is string => photoDuCse(c, orgId));
  if (!valides.length) return;
  const supabase = await createClient();
  await supabase.storage.from(BUCKET_PHOTOS).remove(valides);
}

/**
 * Ménage du dossier du membre : photos déposées il y a plus de 6 h et utilisées par aucune de
 * ses annonces (formulaire abandonné, import non publié). Sans effet bloquant.
 */
export async function menagePhotos(session: SessionOk): Promise<void> {
  try {
    const { org_id: orgId, user_id: userId } = session.membership;
    const supabase = await createClient();
    const [fichiers, vitrine] = await Promise.all([
      supabase.storage.from(BUCKET_PHOTOS).list(`${orgId}/${userId}`, { limit: 200 }),
      lireMurDuCse(userId),
    ]);
    if (fichiers.error || !fichiers.data || !vitrine) return;
    const utilisees = new Set(vitrine.annonces.flatMap((a) => a.photos));
    const limite = Date.now() - ORPHELINE_APRES_MS;
    const orphelines = fichiers.data
      .map((f) => ({ chemin: `${orgId}/${userId}/${f.name}`, cree: Date.parse(f.created_at ?? "") }))
      .filter((f) => photoDuMembre(f.chemin, orgId, userId) && !utilisees.has(f.chemin) && Number.isFinite(f.cree) && f.cree < limite)
      .map((f) => f.chemin);
    if (orphelines.length) await supabase.storage.from(BUCKET_PHOTOS).remove(orphelines);
  } catch {
    // Ménage : jamais bloquant.
  }
}

export type AnnonceEnLigne = {
  site: Site;
  lien: string;
  /** La page a été lue (sinon : site qui bloque la lecture automatique, page introuvable…). */
  lue: boolean;
} & AnnonceImportee;

/**
 * Lit l'annonce en ligne d'un membre (lien Leboncoin, Vinted ou autre). Si la page ne peut
 * pas être lue, renvoie quand même le lien et, si l'adresse le permet, un titre : le membre
 * complète la fiche à la main.
 */
export async function lireAnnonceEnLigne(saisie: unknown): Promise<{ ok: true; valeur: AnnonceEnLigne } | { ok: false; erreur: string }> {
  const analyse = analyserLien(saisie);
  if (!analyse.ok) return analyse;
  const { url, site } = analyse.valeur;
  const repli: AnnonceEnLigne = { site, lien: url.toString(), lue: false, titre: titreDepuisLien(url), description: null, prixCentimes: null, photos: [] };
  try {
    const r = await lireSurLeWeb(url, "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5", PAGE_MAX_OCTETS);
    const html = new TextDecoder("utf-8", { fatal: false }).decode(r.octets);
    if (r.statut !== 200 || !/html/.test(r.type) || pageBloquee(r.statut, html)) return { ok: true, valeur: repli };
    const lu = extraireAnnonce(html, r.url);
    if (!lu.titre && !lu.description && lu.prixCentimes === null && lu.photos.length === 0) return { ok: true, valeur: repli };
    return { ok: true, valeur: { ...lu, titre: lu.titre ?? repli.titre, site, lien: url.toString(), lue: true } };
  } catch {
    return { ok: true, valeur: repli };
  }
}

/**
 * Départ d'un membre (retrait par un admin) : ses annonces disparaissent avec son adhésion
 * (base) ; ses photos sont retirées ici, avec la session de l'admin (politique Storage :
 * admin du CSE). Sans effet bloquant : un échec laisse des fichiers privés orphelins.
 */
export async function retirerPhotosDuMembre(orgId: string, userId: string): Promise<void> {
  if (!estUuid(orgId) || !estUuid(userId)) return;
  try {
    const supabase = await createClient();
    const stockage = supabase.storage.from(BUCKET_PHOTOS);
    for (let tour = 0; tour < 10; tour++) {
      const { data, error } = await stockage.list(`${orgId}/${userId}`, { limit: 100 });
      if (error || !data || data.length === 0) return;
      const { error: e2 } = await stockage.remove(data.map((f) => `${orgId}/${userId}/${f.name}`));
      if (e2) return;
    }
  } catch {
    // Jamais bloquant.
  }
}
