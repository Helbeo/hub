// Rubrique « Vos droits » (migration 34) : lectures côté serveur. Tout est lu sous RLS
// (membres du CSE, rubrique active) et filtré en plus sur le CSE de la session (règle de
// CLAUDE.md : un super-admin voit tous les CSE). Les appelants ont déjà vérifié la session
// (exigerModule ou exigerAdmin + rubrique active).
// PDF : bucket privé, URL signées valables une heure, seulement pour des chemins rangés
// dans le dossier du CSE.
import "server-only";
import type { Session } from "@/lib/session";
import { documentDuCse } from "@/lib/elections-regles";
import { getModuleSession } from "@/lib/modules";
import { BUCKET_DROITS, type Fiche } from "@/lib/droits-regles";
import { createClient } from "@/lib/supabase/server";

type SessionOk = Extract<Session, { kind: "ok" }>;

export type FicheAffichee = Fiche & { pdfUrl: string | null };

const COLONNES = "id, topic, title, body, file_path";
const DUREE_URL_S = 60 * 60;

/** Toutes les fiches du CSE, avec l'URL de leur PDF (le regroupement par thème se fait à l'affichage). */
export async function fichesDuCse(session: SessionOk): Promise<FicheAffichee[]> {
  const supabase = await createClient();
  const orgId = session.membership.org_id;
  const { data, error } = await supabase
    .schema("droits")
    .from("entries")
    .select(COLONNES)
    .eq("org_id", session.membership.org_id)
    .returns<Fiche[]>();
  if (error) throw new Error(error.message);
  const liste = data ?? [];

  const chemins = [...new Set(liste.map((c) => c.file_path).filter((c): c is string => documentDuCse(c, orgId)))];
  const urls = new Map<string, string>();
  if (chemins.length) {
    const r = await supabase.storage.from(BUCKET_DROITS).createSignedUrls(chemins, DUREE_URL_S);
    // PDF absent ou illisible : pas de lien, la réponse reste lisible.
    if (!r.error) for (const u of r.data ?? []) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
  }
  return liste.map((c) => ({ ...c, pdfUrl: c.file_path ? (urls.get(c.file_path) ?? null) : null }));
}

/** Une fiche du CSE (administration) ; null si elle n'existe pas ou n'est pas de ce CSE. */
export async function ficheDuCse(session: SessionOk, id: string): Promise<FicheAffichee | null> {
  return (await fichesDuCse(session)).find((c) => c.id === id) ?? null;
}

/** PDF actuel d'une fiche du CSE (action d'enregistrement) ; undefined s'il est introuvable. */
export async function pdfActuel(session: SessionOk, id: string): Promise<string | null | undefined> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("droits")
    .from("entries")
    .select("file_path")
    .eq("org_id", session.membership.org_id)
    .eq("id", id)
    .maybeSingle<{ file_path: string | null }>();
  if (error) throw new Error(error.message);
  return data ? data.file_path : undefined;
}

/** La rubrique est-elle active pour le CSE de la session ? (pages et actions de /admin/droits) */
export async function rubriqueActive(): Promise<boolean> {
  return Boolean(await getModuleSession("droits"));
}
