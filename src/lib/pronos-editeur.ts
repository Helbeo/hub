// Lectures du calendrier commun des matchs (P6) : super-admins seulement,
// dans la console admin.<domaine>/pronos (exigerSuperAdmin). Le catalogue (compétitions, matchs, équipes) est commun
// à tous les CSE et n'a pas d'org_id : exceptions nommées dans tests/unit/lectures-cse.test.ts,
// comme la lecture du statut de super-admin (src/lib/super-admin.ts), qui porte sur le compte.
import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { StatutMatch } from "@/lib/pronos-editeur-regles";
import type { Equipe } from "@/lib/pronos-regles";

async function pronos() {
  return (await createClient()).schema("pronos");
}

export type CompetitionEditeur = { id: string; sport: string; name: string; season: string; starts_at: string; ends_at: string };

/** Tout le catalogue, les compétitions les plus récentes d'abord. */
export async function lireCompetitionsEditeur(): Promise<CompetitionEditeur[]> {
  const { data, error } = await (await pronos())
    .from("competitions")
    .select("id, sport, name, season, starts_at, ends_at")
    .order("starts_at", { ascending: false })
    .returns<CompetitionEditeur[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

export type MatchEditeur = {
  id: string;
  competition_id: string;
  kickoff_at: string;
  status: StatutMatch;
  home_team_id: string | null;
  away_team_id: string | null;
  home_label: string | null;
  away_label: string | null;
  home: Equipe | null;
  away: Equipe | null;
  stage: { name: string; position: number; knockout: boolean };
};

/** Matchs d'une compétition (tous statuts), par coup d'envoi. */
export async function lireMatchsEditeur(competition: string): Promise<MatchEditeur[]> {
  const { data, error } = await (await pronos())
    .from("matches")
    .select(
      "id, competition_id, kickoff_at, status, home_team_id, away_team_id, home_label, away_label, " +
        "home:teams!matches_home_team_id_fkey(name, flag), away:teams!matches_away_team_id_fkey(name, flag), stage:stages(name, position, knockout)",
    )
    .eq("competition_id", competition)
    .order("kickoff_at", { ascending: true })
    .returns<MatchEditeur[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Statut actuel d'un match, ou null s'il n'existe pas. */
export async function lireStatutMatch(match: string): Promise<StatutMatch | null> {
  const { data, error } = await (await pronos()).from("matches").select("status").eq("id", match).maybeSingle<{ status: StatutMatch }>();
  if (error) throw new Error(error.message);
  return data?.status ?? null;
}

/** Équipes d'un sport, pour compléter une affiche. */
export async function lireEquipes(sport: string): Promise<{ id: string; name: string }[]> {
  const { data, error } = await (await pronos())
    .from("teams")
    .select("id, name")
    .eq("sport", sport)
    .order("name", { ascending: true })
    .returns<{ id: string; name: string }[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}
