// Lectures de PRONOS (P4a, P4b), sous RLS, filtrées explicitement sur le CSE de la session
// (règle de CLAUDE.md, tests/unit/lectures-cse.test.ts). Le contenu des pronostics des
// autres n'est lisible qu'une fois la question révélée : la RLS de pronos.predictions
// (question_revealed) le garantit, les écrans P4b ne le demandent qu'à ce moment.
import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { PronoLu, PronoParticipant, QuestionLue } from "@/lib/pronos-regles";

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
  "id, contest_id, kind, label, locks_at, status, position, points, revealed_at, match_id, about_match_id, " +
  "answer_home, answer_away, answer_choice_id, answer_number, answer_bool, " +
  "match:matches!questions_match_id_competition_id_fkey(kickoff_at, status, home_score, away_score, home_label, away_label, " +
  "stage:stages(name, knockout), home:teams!matches_home_team_id_fkey(name, flag), away:teams!matches_away_team_id_fkey(name, flag)), " +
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

// -----------------------------------------------------------------------------
// P4b : classement, participants, pronos révélés
// -----------------------------------------------------------------------------

export type LigneClassement = {
  participant_id: string;
  points: number;
  exact_count: number;
  outcome_count: number;
  rank: number;
  computed_at: string;
};

const CHAMPS_CLASSEMENT = "participant_id, points, exact_count, outcome_count, rank, computed_at";

/** Classement en cache d'un concours (moteur P2), par rang. */
export async function lireClassement(session: SessionOk, concours: string): Promise<LigneClassement[]> {
  const db = await pronos();
  const { data, error } = await db
    .from("standings")
    .select(CHAMPS_CLASSEMENT)
    .eq("org_id", session.membership.org_id)
    .eq("contest_id", concours)
    .order("rank", { ascending: true })
    .returns<LigneClassement[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Lignes de classement de ces participations (rang de l'utilisateur dans chaque concours). */
export async function lireMesRangs(session: SessionOk, participations: readonly string[]): Promise<(LigneClassement & { contest_id: string })[]> {
  if (participations.length === 0) return [];
  const db = await pronos();
  const { data, error } = await db
    .from("standings")
    .select(`contest_id, ${CHAMPS_CLASSEMENT}`)
    .eq("org_id", session.membership.org_id)
    .in("participant_id", participations)
    .returns<(LigneClassement & { contest_id: string })[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

export type ParticipantLu = { id: string; user_id: string | null; excluded_at: string | null; joined_at: string };

/** Participants d'un concours (anonymisés et exclus compris : à filtrer selon l'écran). */
export async function lireParticipants(session: SessionOk, concours: string): Promise<ParticipantLu[]> {
  const db = await pronos();
  const { data, error } = await db
    .from("participants")
    .select("id, user_id, excluded_at, joined_at")
    .eq("org_id", session.membership.org_id)
    .eq("contest_id", concours)
    .returns<ParticipantLu[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Noms des membres du CSE (platform.memberships.display_name), par paquets de 100 comptes. */
export async function lireNoms(session: SessionOk, comptes: readonly (string | null)[]): Promise<Map<string, string>> {
  const ids = [...new Set(comptes.filter((c): c is string => c !== null))];
  const supabase = await createClient();
  const noms = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase
      .from("memberships")
      .select("user_id, display_name")
      .eq("org_id", session.membership.org_id)
      .in("user_id", ids.slice(i, i + 100))
      .returns<{ user_id: string; display_name: string }[]>();
    if (error) throw new Error(error.message);
    for (const m of data ?? []) noms.set(m.user_id, m.display_name);
  }
  return noms;
}

/** Pronostics d'une question : ceux de tous les participants si elle est révélée (RLS), sinon le sien seulement. */
export async function lirePronosQuestion(session: SessionOk, question: string): Promise<PronoParticipant[]> {
  const db = await pronos();
  const { data, error } = await db
    .from("predictions")
    .select(`participant_id, ${CHAMPS_PRONO}`)
    .eq("org_id", session.membership.org_id)
    .eq("question_id", question)
    .returns<PronoParticipant[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Pronostics d'un participant : questions révélées seulement pour un autre que soi (RLS). */
export async function lirePronosParticipant(session: SessionOk, participant: string): Promise<PronoParticipant[]> {
  const db = await pronos();
  const { data, error } = await db
    .from("predictions")
    .select(`participant_id, ${CHAMPS_PRONO}`)
    .eq("org_id", session.membership.org_id)
    .eq("participant_id", participant)
    .returns<PronoParticipant[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}
