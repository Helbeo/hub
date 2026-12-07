// Lectures des écrans admin de PRONOS (P5a) : réservées aux admins du CSE (exigerAdminPronos,
// en plus de la garde du module), sous RLS et filtrées sur le CSE de la session
// (tests/unit/lectures-cse.test.ts). Seule exception nommée : le catalogue des compétitions,
// commun à tous les CSE (aucun org_id, données de l'Éditeur).
import "server-only";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { estAdminDuCse } from "@/lib/session-state";
import type { Statut } from "@/lib/pronos-admin-regles";

type SessionOk = { membership: { org_id: string; user_id: string } };

/** Session admin du CSE, ou page « introuvable » (même réponse qu'un module inactif). */
export function exigerAdminPronos<S>(session: S): S {
  if (!estAdminDuCse(session as never)) notFound();
  return session;
}

/** Vrai si la session est celle d'un admin du CSE (actions). */
export function estAdminPronos(session: unknown): boolean {
  return estAdminDuCse(session as never);
}

export type ConcoursAdmin = {
  id: string;
  kind: "evenement" | "quotidien";
  title: string;
  status: Statut;
  starts_at: string;
  closes_at: string;
  resolves_at: string;
  points_exact: number;
  points_outcome: number;
  points_goal_diff: number;
  stage_multipliers: Record<string, number>;
  default_score_enabled: boolean;
  competition: { name: string; season: string; stages: { code: string; name: string; position: number }[] } | null;
};

const CHAMPS =
  "id, kind, title, status, starts_at, closes_at, resolves_at, points_exact, points_outcome, points_goal_diff, " +
  "stage_multipliers, default_score_enabled, competition:competitions(name, season, stages(code, name, position))";

async function pronos() {
  return (await createClient()).schema("pronos");
}

/** Tous les concours du CSE, brouillons compris (visibles des admins par la RLS), les plus récents d'abord. */
export async function lireConcoursAdmin(session: SessionOk): Promise<ConcoursAdmin[]> {
  const db = await pronos();
  const { data, error } = await db
    .from("contests")
    .select(CHAMPS)
    .eq("org_id", session.membership.org_id)
    .order("created_at", { ascending: false })
    .returns<ConcoursAdmin[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Un concours du CSE (tout statut), phases triées, ou null. */
export async function lireConcoursAdminUn(session: SessionOk, id: string): Promise<ConcoursAdmin | null> {
  const db = await pronos();
  const { data, error } = await db
    .from("contests")
    .select(CHAMPS)
    .eq("org_id", session.membership.org_id)
    .eq("id", id)
    .maybeSingle<ConcoursAdmin>();
  if (error) throw new Error(error.message);
  if (data?.competition) data.competition.stages = [...data.competition.stages].sort((a, b) => a.position - b.position);
  return data;
}

export type CompetitionLue = { id: string; name: string; season: string; starts_at: string; ends_at: string };

/** Catalogue (commun à tous les CSE) : compétitions pas encore terminées, par date de début. */
export async function lireCompetitions(): Promise<CompetitionLue[]> {
  const db = await pronos();
  const { data, error } = await db
    .from("competitions")
    .select("id, name, season, starts_at, ends_at")
    .gt("ends_at", new Date().toISOString())
    .order("starts_at", { ascending: true })
    .returns<CompetitionLue[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Nombre de pronostics par question d'un concours (jamais leur contenu) : pronos.question_prediction_counts. */
export async function lireNombresPronos(concours: string): Promise<Map<string, number>> {
  const db = await pronos();
  const { data, error } = await db.rpc("question_prediction_counts", { p_contest_id: concours });
  if (error) throw new Error(error.message);
  const lignes = (data ?? []) as { question_id: string; predictions: number }[];
  return new Map(lignes.map((r) => [r.question_id, r.predictions]));
}

export type QuestionAdminLue = {
  id: string;
  contest_id: string;
  kind: "score" | "choix" | "oui_non" | "nombre";
  match_id: string | null;
  about_match_id: string | null;
};

/** Une question du CSE (type et liens), relue par les actions avant d'appeler la base. */
export async function lireQuestionAdmin(session: SessionOk, id: string): Promise<QuestionAdminLue | null> {
  const db = await pronos();
  const { data, error } = await db
    .from("questions")
    .select("id, contest_id, kind, match_id, about_match_id")
    .eq("org_id", session.membership.org_id)
    .eq("id", id)
    .maybeSingle<QuestionAdminLue>();
  if (error) throw new Error(error.message);
  return data;
}
