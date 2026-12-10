// Rubrique « Vos élus » (migration 31) : lectures côté serveur. Tout est lu sous RLS
// (membres du CSE, rubrique active) et filtré en plus sur le CSE de la session (règle de
// CLAUDE.md : un super-admin voit tous les CSE). Les appelants ont déjà vérifié la session
// (exigerModule, getModuleSession ou exigerAdmin + rubrique active).
// Photos : bucket privé, URL signées valables une heure, seulement pour des chemins rangés
// dans le dossier du CSE.
import "server-only";
import type { Session } from "@/lib/session";
import { BUCKET_PHOTOS, photoDuCse, trierCommissions, trierElus, type Commission, type ContactCse, type Elu } from "@/lib/elus-regles";
import {
  BUCKET_DOCUMENTS,
  documentDuCse,
  prochaineElection,
  type Candidat,
  type Election,
  type ListeCandidats,
} from "@/lib/elections-regles";
import { aujourdhuiParis } from "@/lib/invitations";
import { getModuleSession } from "@/lib/modules";
import { createClient } from "@/lib/supabase/server";

type SessionOk = Extract<Session, { kind: "ok" }>;

export type EluAffiche = Elu & { photoUrl: string | null };

const COLONNES_ELU = "id, full_name, mandate, office, college, union_name, job_title, email, phone, photo_path";
const DUREE_URL_S = 60 * 60;

async function client() {
  return createClient();
}

/** URL signées des photos du CSE (chemin → URL), en une requête. */
async function urlsPhotos(orgId: string, chemins: (string | null)[]): Promise<Map<string, string>> {
  const valides = [...new Set(chemins.filter((c): c is string => photoDuCse(c, orgId)))];
  const urls = new Map<string, string>();
  if (!valides.length) return urls;
  const { data, error } = await (await client()).storage.from(BUCKET_PHOTOS).createSignedUrls(valides, DUREE_URL_S);
  // Photo absente ou illisible : la carte affiche les initiales.
  if (error) return urls;
  for (const u of data ?? []) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
  return urls;
}

/** Tous les élus du CSE (fonction d'abord, puis par nom), avec leur photo. */
export async function elusDuCse(session: SessionOk): Promise<EluAffiche[]> {
  const db = (await client()).schema("elus");
  const { data, error } = await db
    .from("representatives")
    .select(COLONNES_ELU)
    .eq("org_id", session.membership.org_id)
    .returns<Elu[]>();
  if (error) throw new Error(error.message);
  const elus = trierElus(data ?? []);
  const urls = await urlsPhotos(session.membership.org_id, elus.map((e) => e.photo_path));
  return elus.map((e) => ({ ...e, photoUrl: e.photo_path ? (urls.get(e.photo_path) ?? null) : null }));
}

/** Un élu du CSE (administration) ; null s'il n'existe pas ou n'est pas de ce CSE. */
export async function eluDuCse(session: SessionOk, id: string): Promise<EluAffiche | null> {
  const db = (await client()).schema("elus");
  const { data, error } = await db
    .from("representatives")
    .select(COLONNES_ELU)
    .eq("org_id", session.membership.org_id)
    .eq("id", id)
    .maybeSingle<Elu>();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const urls = await urlsPhotos(session.membership.org_id, [data.photo_path]);
  return { ...data, photoUrl: data.photo_path ? (urls.get(data.photo_path) ?? null) : null };
}

type LigneCommission = { id: string; name: string; description: string | null };
type LigneMembre = { commission_id: string; representative_id: string; is_chair: boolean };

/** Commissions du CSE (par nom), avec leurs membres et leur président. */
export async function commissionsDuCse(session: SessionOk): Promise<Commission[]> {
  const db = (await client()).schema("elus");
  const [commissions, membres] = await Promise.all([
    db.from("commissions").select("id, name, description").eq("org_id", session.membership.org_id).returns<LigneCommission[]>(),
    db
      .from("commission_members")
      .select("commission_id, representative_id, is_chair")
      .eq("org_id", session.membership.org_id)
      .returns<LigneMembre[]>(),
  ]);
  if (commissions.error) throw new Error(commissions.error.message);
  if (membres.error) throw new Error(membres.error.message);
  return trierCommissions(
    (commissions.data ?? []).map((c) => {
      const siens = (membres.data ?? []).filter((m) => m.commission_id === c.id);
      return {
        ...c,
        membres: siens.map((m) => m.representative_id),
        president: siens.find((m) => m.is_chair)?.representative_id ?? null,
      };
    }),
  );
}

/** Une commission du CSE (administration) ; null si elle n'existe pas ou n'est pas de ce CSE. */
export async function commissionDuCse(session: SessionOk, id: string): Promise<Commission | null> {
  return (await commissionsDuCse(session)).find((c) => c.id === id) ?? null;
}

/** Contact général du CSE ; null s'il n'y en a pas. */
export async function contactDuCse(session: SessionOk): Promise<ContactCse | null> {
  const db = (await client()).schema("elus");
  const { data, error } = await db
    .from("contacts")
    .select("email, phone, location, office_hours")
    .eq("org_id", session.membership.org_id)
    .maybeSingle<ContactCse>();
  if (error) throw new Error(error.message);
  return data;
}

/** Chemin de la photo actuelle d'un élu du CSE (action d'enregistrement) ; undefined si l'élu est introuvable. */
export async function photoActuelle(session: SessionOk, id: string): Promise<string | null | undefined> {
  const db = (await client()).schema("elus");
  const { data, error } = await db
    .from("representatives")
    .select("photo_path")
    .eq("org_id", session.membership.org_id)
    .eq("id", id)
    .maybeSingle<{ photo_path: string | null }>();
  if (error) throw new Error(error.message);
  return data ? data.photo_path : undefined;
}

/** La rubrique est-elle active pour le CSE de la session ? (pages et actions de /admin/elus) */
export async function rubriqueActive(): Promise<boolean> {
  return Boolean(await getModuleSession("elus"));
}

// -----------------------------------------------------------------------------
// Élections et candidats (migration 32)
// -----------------------------------------------------------------------------
type LigneListe = Omit<ListeCandidats, "candidats">;
type LigneCandidat = Candidat & { list_id: string };

export type ListeAffichee = ListeCandidats & { professionDeFoiUrl: string | null };
export type ElectionAffichee = Election & { listes: ListeAffichee[] };

/** URL signées des professions de foi du CSE (chemin → URL), en une requête. */
async function urlsDocuments(orgId: string, chemins: (string | null)[]): Promise<Map<string, string>> {
  const valides = [...new Set(chemins.filter((c): c is string => documentDuCse(c, orgId)))];
  const urls = new Map<string, string>();
  if (!valides.length) return urls;
  const { data, error } = await (await client()).storage.from(BUCKET_DOCUMENTS).createSignedUrls(valides, DUREE_URL_S);
  if (error) return urls;
  for (const u of data ?? []) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
  return urls;
}

/** Toutes les élections du CSE (la plus récente d'abord), avec leurs listes et candidats. */
export async function electionsDuCse(session: SessionOk): Promise<ElectionAffichee[]> {
  const db = (await client()).schema("elus");
  const [elections, listes, candidats] = await Promise.all([
    db
      .from("elections")
      .select("id, title, first_round, second_round, description, url")
      .eq("org_id", session.membership.org_id)
      .order("first_round", { ascending: false })
      .returns<Election[]>(),
    db
      .from("candidate_lists")
      .select("id, election_id, name, college, manifesto_path")
      .eq("org_id", session.membership.org_id)
      .returns<LigneListe[]>(),
    db
      .from("candidates")
      .select("list_id, full_name, mandate, position, job_title")
      .eq("org_id", session.membership.org_id)
      .returns<LigneCandidat[]>(),
  ]);
  for (const r of [elections, listes, candidats]) if (r.error) throw new Error(r.error.message);
  const urls = await urlsDocuments(session.membership.org_id, (listes.data ?? []).map((l) => l.manifesto_path));
  const collateur = new Intl.Collator("fr-FR", { sensitivity: "base" });
  return (elections.data ?? []).map((e) => ({
    ...e,
    listes: (listes.data ?? [])
      .filter((l) => l.election_id === e.id)
      .sort((a, b) => collateur.compare(a.college ?? "", b.college ?? "") || collateur.compare(a.name, b.name))
      .map((l) => ({
        ...l,
        candidats: (candidats.data ?? [])
          .filter((c) => c.list_id === l.id)
          .map(({ full_name, mandate, position, job_title }) => ({ full_name, mandate, position, job_title }))
          .sort((a, b) => (a.mandate === b.mandate ? a.position - b.position : a.mandate === "titulaire" ? -1 : 1)),
        professionDeFoiUrl: l.manifesto_path ? (urls.get(l.manifesto_path) ?? null) : null,
      })),
  }));
}

/** Une élection du CSE (administration) ; null si elle n'existe pas ou n'est pas de ce CSE. */
export async function electionDuCse(session: SessionOk, id: string): Promise<ElectionAffichee | null> {
  return (await electionsDuCse(session)).find((e) => e.id === id) ?? null;
}

/** Profession de foi actuelle d'une liste du CSE (action d'enregistrement) ; undefined si la liste est introuvable. */
export async function professionDeFoiActuelle(session: SessionOk, id: string): Promise<string | null | undefined> {
  const db = (await client()).schema("elus");
  const { data, error } = await db
    .from("candidate_lists")
    .select("manifesto_path")
    .eq("org_id", session.membership.org_id)
    .eq("id", id)
    .maybeSingle<{ manifesto_path: string | null }>();
  if (error) throw new Error(error.message);
  return data ? data.manifesto_path : undefined;
}

/** Accueil : prochaine élection du CSE (date du 1er tour), lue seulement si la rubrique est active. */
export async function prochaineElectionDuCse(session: SessionOk): Promise<Election | null> {
  const db = (await client()).schema("elus");
  const { data, error } = await db
    .from("elections")
    .select("id, title, first_round, second_round, description, url")
    .eq("org_id", session.membership.org_id)
    .returns<Election[]>();
  if (error) throw new Error(error.message);
  return prochaineElection(data ?? [], aujourdhuiParis(new Date()));
}
