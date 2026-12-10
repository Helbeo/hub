// Rubrique « Comptes rendus » (migration 33) : lectures côté serveur. Tout est lu sous RLS
// (membres du CSE, rubrique active) et filtré en plus sur le CSE de la session (règle de
// CLAUDE.md : un super-admin voit tous les CSE). Les appelants ont déjà vérifié la session
// (exigerModule ou exigerAdmin + rubrique active).
// PDF : bucket privé, URL signées valables une heure, seulement pour des chemins rangés
// dans le dossier du CSE.
import "server-only";
import type { Session } from "@/lib/session";
import { documentDuCse } from "@/lib/elections-regles";
import { getModuleSession } from "@/lib/modules";
import { BUCKET_COMPTES_RENDUS, trierComptesRendus, type CompteRendu } from "@/lib/reunions-regles";
import { createClient } from "@/lib/supabase/server";

type SessionOk = Extract<Session, { kind: "ok" }>;

export type CompteRenduAffiche = CompteRendu & { pdfUrl: string | null };

const COLONNES = "id, title, meeting_date, kind, summary, file_path";
const DUREE_URL_S = 60 * 60;

/** Tous les comptes rendus du CSE (le plus récent d'abord), avec l'URL de leur PDF. */
export async function comptesRendusDuCse(session: SessionOk): Promise<CompteRenduAffiche[]> {
  const supabase = await createClient();
  const orgId = session.membership.org_id;
  const { data, error } = await supabase
    .schema("reunions")
    .from("minutes")
    .select(COLONNES)
    .eq("org_id", session.membership.org_id)
    .returns<CompteRendu[]>();
  if (error) throw new Error(error.message);
  const liste = trierComptesRendus(data ?? []);

  const chemins = [...new Set(liste.map((c) => c.file_path).filter((c): c is string => documentDuCse(c, orgId)))];
  const urls = new Map<string, string>();
  if (chemins.length) {
    const r = await supabase.storage.from(BUCKET_COMPTES_RENDUS).createSignedUrls(chemins, DUREE_URL_S);
    // PDF absent ou illisible : pas de lien, le résumé reste lisible.
    if (!r.error) for (const u of r.data ?? []) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
  }
  return liste.map((c) => ({ ...c, pdfUrl: c.file_path ? (urls.get(c.file_path) ?? null) : null }));
}

/** Un compte rendu du CSE (administration) ; null s'il n'existe pas ou n'est pas de ce CSE. */
export async function compteRenduDuCse(session: SessionOk, id: string): Promise<CompteRenduAffiche | null> {
  return (await comptesRendusDuCse(session)).find((c) => c.id === id) ?? null;
}

/** PDF actuel d'un compte rendu du CSE (action d'enregistrement) ; undefined s'il est introuvable. */
export async function pdfActuel(session: SessionOk, id: string): Promise<string | null | undefined> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("reunions")
    .from("minutes")
    .select("file_path")
    .eq("org_id", session.membership.org_id)
    .eq("id", id)
    .maybeSingle<{ file_path: string | null }>();
  if (error) throw new Error(error.message);
  return data ? data.file_path : undefined;
}

/** La rubrique est-elle active pour le CSE de la session ? (pages et actions de /admin/reunions) */
export async function rubriqueActive(): Promise<boolean> {
  return Boolean(await getModuleSession("reunions"));
}
