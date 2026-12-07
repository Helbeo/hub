// Lectures des mini-ligues PRONOS (P8), sous RLS, filtrées explicitement sur le CSE de la
// session (règle de CLAUDE.md, tests/unit/lectures-cse.test.ts). La RLS ne montre une ligue
// qu'à ses membres et aux admins du CSE ; les écrans salarié filtrent en plus sur la
// participation de l'utilisateur, pour qu'un admin ne voie dans « Mes ligues » que les siennes.
import "server-only";
import { createClient } from "@/lib/supabase/server";

type SessionOk = { membership: { org_id: string; user_id: string } };

export type LigueLue = { id: string; contest_id: string; name: string; points_since: string | null; created_at: string };
export type MembreLigue = { league_id: string; participant_id: string; added_at: string };
export type LigneLigue = { participant_id: string; points: number; exact_count: number; outcome_count: number; rank: number };

const CHAMPS_LIGUE = "id, contest_id, name, points_since, created_at";

async function pronos() {
  return (await createClient()).schema("pronos");
}

/** Ligues d'un concours (admin : toutes celles du CSE ; salarié : la RLS limite aux siennes). */
export async function lireLiguesConcours(session: SessionOk, concours: string): Promise<LigueLue[]> {
  const db = await pronos();
  const { data, error } = await db
    .from("leagues")
    .select(CHAMPS_LIGUE)
    .eq("org_id", session.membership.org_id)
    .eq("contest_id", concours)
    .order("name", { ascending: true })
    .returns<LigueLue[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Membres des ligues d'un concours. */
export async function lireMembresConcours(session: SessionOk, concours: string): Promise<MembreLigue[]> {
  const db = await pronos();
  const { data, error } = await db
    .from("league_members")
    .select("league_id, participant_id, added_at")
    .eq("org_id", session.membership.org_id)
    .eq("contest_id", concours)
    .returns<MembreLigue[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Ligues dont cette participation est membre (bloc « Mes ligues »). */
export async function lireMesLigues(session: SessionOk, participation: string | null): Promise<LigueLue[]> {
  if (!participation) return [];
  const db = await pronos();
  const { data: adhesions, error: e1 } = await db
    .from("league_members")
    .select("league_id")
    .eq("org_id", session.membership.org_id)
    .eq("participant_id", participation)
    .returns<{ league_id: string }[]>();
  if (e1) throw new Error(e1.message);
  const ids = (adhesions ?? []).map((a) => a.league_id);
  if (ids.length === 0) return [];
  const { data, error } = await db
    .from("leagues")
    .select(CHAMPS_LIGUE)
    .eq("org_id", session.membership.org_id)
    .in("id", ids)
    .order("name", { ascending: true })
    .returns<LigueLue[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Une ligue du CSE visible par l'appelant, dans ce concours ; null sinon. */
export async function lireUneLigue(session: SessionOk, concours: string, ligue: string): Promise<LigueLue | null> {
  const db = await pronos();
  const { data, error } = await db
    .from("leagues")
    .select(CHAMPS_LIGUE)
    .eq("org_id", session.membership.org_id)
    .eq("contest_id", concours)
    .eq("id", ligue)
    .maybeSingle<LigueLue>();
  if (error) throw new Error(error.message);
  return data;
}

/**
 * Classement d'une ligue (pronos.league_standings, migration 17). Toujours appelé APRÈS
 * lireUneLigue, qui vérifie que la ligue est du CSE de la session (un super-admin
 * verrait sinon celles des autres CSE).
 */
export async function lireClassementLigue(ligue: LigueLue): Promise<LigneLigue[]> {
  const db = await pronos();
  const { data, error } = await db.rpc("league_standings", { p_league: ligue.id });
  if (error) throw new Error(error.message);
  return (data ?? []) as LigneLigue[];
}
