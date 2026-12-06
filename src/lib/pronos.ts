// Lectures de PRONOS (P4a), sous RLS, filtrées explicitement sur le CSE de la session
// (règle de CLAUDE.md, tests/unit/lectures-cse.test.ts). Le contenu des pronostics des
// autres n'est jamais lu ici : seulement ceux de l'utilisateur.
import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { PronoLu, QuestionLue } from "@/lib/pronos-regles";

type SessionOk = { membership: { org_id: string; user_id: string } };

export type ConcoursLu = {
  id: string;
  title: string;
  status: "ouvert" | "termine";
  kind: "evenement" | "quotidien";
  closes_at: string;
  points_exact: number;
  points_outcome: number;
  points_goal_diff: number;
};

export type ReglementLu = { version: number; body: string };

const CHAMPS_CONCOURS = "id, title, status, kind, closes_at, points_exact, points_outcome, points_goal_diff";

const CHAMPS_QUESTION =
  "id, contest_id, kind, label, locks_at, status, position, points, revealed_at, " +
  "match:matches!questions_match_id_competition_id_fkey(kickoff_at, status, home_score, away_score, home_label, away_label, " +
  "stage:stages(name), home:teams!matches_home_team_id_fkey(name, flag), away:teams!matches_away_team_id_fkey(name, flag)), " +
  "about:matches!questions_about_match_id_fkey(kickoff_at, status), " +
  "choix:question_choices!question_choices_question_id_org_id_fkey(id, label, position)";

const CHAMPS_PRONO = "question_id, home_score, away_score, choice_id, number_value, bool_value, points, is_default";

async function pronos() {
  return (await createClient()).schema("pronos");
}

/** Concours visibles d'un salarié : ouverts et terminés (jamais les brouillons). */
export async function lireConcours(session: SessionOk): Promise<ConcoursLu[]> {
  const db = await pronos();
  const { data, error } = await db
    .from("contests")
    .select(CHAMPS_CONCOURS)
    .eq("org_id", session.membership.org_id)
    .in("status", ["ouvert", "termine"])
    .order("closes_at", { ascending: true })
    .returns<ConcoursLu[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Un concours visible (ouvert ou terminé) du CSE, ou null. */
export async function lireUnConcours(session: SessionOk, id: string): Promise<ConcoursLu | null> {
  const db = await pronos();
  const { data, error } = await db
    .from("contests")
    .select(CHAMPS_CONCOURS)
    .eq("org_id", session.membership.org_id)
    .eq("id", id)
    .in("status", ["ouvert", "termine"])
    .maybeSingle<ConcoursLu>();
  if (error) throw new Error(error.message);
  return data;
}

/** Questions de ces concours (avec match, équipes et choix). */
export async function lireQuestions(session: SessionOk, concours: readonly string[]): Promise<(QuestionLue & { contest_id: string })[]> {
  if (concours.length === 0) return [];
  const db = await pronos();
  const { data, error } = await db
    .from("questions")
    .select(CHAMPS_QUESTION)
    .eq("org_id", session.membership.org_id)
    .in("contest_id", concours)
    .order("position", { ascending: true })
    .returns<(QuestionLue & { contest_id: string })[]>();
  if (error) throw new Error(error.message);
  return (data ?? []).map((q) => ({ ...q, choix: [...q.choix].sort((a, b) => a.position - b.position) }));
}

/** Participations de l'utilisateur à ces concours (exclusion comprise). */
export async function lireParticipations(session: SessionOk, concours: readonly string[]) {
  if (concours.length === 0) return [];
  const db = await pronos();
  const { data, error } = await db
    .from("participants")
    .select("id, contest_id, excluded_at")
    .eq("org_id", session.membership.org_id)
    .eq("user_id", session.membership.user_id)
    .in("contest_id", concours)
    .returns<{ id: string; contest_id: string; excluded_at: string | null }[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Pronostics de l'utilisateur (ses participations seulement). */
export async function lirePronos(session: SessionOk, participations: readonly string[]): Promise<PronoLu[]> {
  if (participations.length === 0) return [];
  const db = await pronos();
  const { data, error } = await db
    .from("predictions")
    .select(CHAMPS_PRONO)
    .eq("org_id", session.membership.org_id)
    .in("participant_id", participations)
    .returns<PronoLu[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Version en vigueur du règlement d'un concours, ou null s'il n'est pas publié. */
export async function lireReglement(session: SessionOk, concours: string): Promise<ReglementLu | null> {
  const db = await pronos();
  const { data, error } = await db
    .from("contest_rules")
    .select("version, body")
    .eq("org_id", session.membership.org_id)
    .eq("contest_id", concours)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle<ReglementLu>();
  if (error) throw new Error(error.message);
  return data;
}

/** Version du règlement déjà acceptée par ce participant (la plus haute), ou null. */
export async function lireAcceptation(session: SessionOk, participant: string | null): Promise<number | null> {
  if (!participant) return null;
  const db = await pronos();
  const { data, error } = await db
    .from("rule_acceptances")
    .select("version")
    .eq("org_id", session.membership.org_id)
    .eq("participant_id", participant)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle<{ version: number }>();
  if (error) throw new Error(error.message);
  return data?.version ?? null;
}
