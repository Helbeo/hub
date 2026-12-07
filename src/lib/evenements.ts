// Événements du CSE (migration 20) : lectures côté serveur. Tout est lu sous RLS et
// filtré en plus sur le CSE de la session (règle de CLAUDE.md : un super-admin voit
// tous les CSE). Images : bucket privé, URL signées valables une heure, seulement pour
// des chemins rangés dans le dossier du CSE.
import "server-only";
import type { Session, SessionClient } from "@/lib/session";
import { BUCKET_IMAGES, imageDuCse } from "@/lib/evenements-regles";
import { createClient } from "@/lib/supabase/server";

type SessionOk = Extract<Session, { kind: "ok" }>;

export type EvenementLu = {
  id: string;
  title: string;
  starts_at: string;
  location: string;
  description: string | null;
  image_path: string | null;
  registrations_open: boolean;
};

export type EvenementAccueil = EvenementLu & { imageUrl: string | null; inscrit: boolean };

const COLONNES = "id, title, starts_at, location, description, image_path, registrations_open";
/** Un événement reste sur l'accueil pendant quelques heures après son début (soirée en cours). */
const VISIBLE_APRES_DEBUT_MS = 6 * 60 * 60 * 1000;
const DUREE_URL_S = 60 * 60;

/** URL signées des images du CSE (chemin → URL), en une requête. */
async function urlsImages(supabase: SessionClient, orgId: string, chemins: (string | null)[]): Promise<Map<string, string>> {
  const valides = [...new Set(chemins.filter((c): c is string => imageDuCse(c, orgId)))];
  const urls = new Map<string, string>();
  if (!valides.length) return urls;
  const { data, error } = await supabase.storage.from(BUCKET_IMAGES).createSignedUrls(valides, DUREE_URL_S);
  // Image absente ou illisible : la carte s'affiche sans image.
  if (error) return urls;
  for (const u of data ?? []) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
  return urls;
}

/** Accueil : événements à venir du CSE, avec l'image et l'inscription du salarié. */
export async function evenementsAccueil(session: SessionOk): Promise<EvenementAccueil[]> {
  const supabase = await createClient();
  const depuis = new Date(Date.now() - VISIBLE_APRES_DEBUT_MS).toISOString();
  const [evenements, inscriptions] = await Promise.all([
    supabase
      .from("events")
      .select(COLONNES)
      .eq("org_id", session.membership.org_id)
      .gte("starts_at", depuis)
      .order("starts_at", { ascending: true })
      .limit(12)
      .returns<EvenementLu[]>(),
    supabase
      .from("event_registrations")
      .select("event_id")
      .eq("org_id", session.membership.org_id)
      .eq("user_id", session.membership.user_id)
      .returns<{ event_id: string }[]>(),
  ]);
  if (evenements.error) throw new Error(evenements.error.message);
  if (inscriptions.error) throw new Error(inscriptions.error.message);
  const liste = evenements.data ?? [];
  const mesInscriptions = new Set((inscriptions.data ?? []).map((i) => i.event_id));
  const urls = await urlsImages(supabase, session.membership.org_id, liste.map((e) => e.image_path));
  return liste.map((e) => ({
    ...e,
    imageUrl: e.image_path ? (urls.get(e.image_path) ?? null) : null,
    inscrit: mesInscriptions.has(e.id),
  }));
}

export type EvenementAdmin = EvenementLu & { imageUrl: string | null; inscrits: number };

/** Administration : tous les événements du CSE (à venir d'abord), avec le nombre d'inscrits. */
export async function evenementsAdmin(session: SessionOk): Promise<EvenementAdmin[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("events")
    .select(`${COLONNES}, event_registrations(count)`)
    .eq("org_id", session.membership.org_id)
    .order("starts_at", { ascending: true })
    .returns<(EvenementLu & { event_registrations: { count: number }[] })[]>();
  if (error) throw new Error(error.message);
  const liste = data ?? [];
  const urls = await urlsImages(supabase, session.membership.org_id, liste.map((e) => e.image_path));
  return liste.map(({ event_registrations, ...e }) => ({
    ...e,
    imageUrl: e.image_path ? (urls.get(e.image_path) ?? null) : null,
    inscrits: event_registrations[0]?.count ?? 0,
  }));
}

export type Inscrit = { nom: string; inscritLe: string };

/** Administration : un événement du CSE et la liste de ses inscrits (null s'il n'existe pas). */
export async function evenementAvecInscrits(
  session: SessionOk,
  id: string,
): Promise<{ evenement: EvenementLu & { imageUrl: string | null }; inscrits: Inscrit[] } | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("events")
    .select(`${COLONNES}, event_registrations(created_at, memberships(display_name))`)
    .eq("org_id", session.membership.org_id)
    .eq("id", id)
    .maybeSingle<EvenementLu & { event_registrations: { created_at: string; memberships: { display_name: string } | null }[] }>();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const { event_registrations, ...evenement } = data;
  const urls = await urlsImages(supabase, session.membership.org_id, [evenement.image_path]);
  const inscrits = event_registrations
    .map((r) => ({ nom: r.memberships?.display_name ?? "Membre", inscritLe: r.created_at }))
    .sort((a, b) => a.inscritLe.localeCompare(b.inscritLe));
  return { evenement: { ...evenement, imageUrl: evenement.image_path ? (urls.get(evenement.image_path) ?? null) : null }, inscrits };
}
