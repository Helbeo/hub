// Lectures de l'écran Éditeur des scores (P6) : super-admins seulement (exigerEditeur,
// en plus de la garde du module). Le catalogue (compétitions, matchs, équipes) est commun
// à tous les CSE et n'a pas d'org_id : exceptions nommées dans tests/unit/lectures-cse.test.ts,
// comme la lecture du statut de super-admin, qui porte sur le compte (user_id).
import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { StatutMatch } from "@/lib/pronos-editeur-regles";
import type { Equipe } from "@/lib/pronos-regles";

type SessionOk = { membership: { user_id: string } };

/** Vrai si le compte connecté est super-admin (platform.platform_admins, sous RLS : chacun ne voit que sa ligne). */
const estSuperAdmin = cache(async (userId: string): Promise<boolean> => {
  const { data, error } = await (await createClient())
    .from("platform_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle<{ user_id: string }>();
  if (error) throw new Error(error.message);
  return data !== null;
});

/** Vrai si la session est celle de l'Éditeur (super-admin) : liens et actions. */
export async function estEditeur(session: SessionOk | null): Promise<boolean> {
  return session ? estSuperAdmin(session.membership.user_id) : false;
}

/** Session de l'Éditeur, ou page « introuvable » (même réponse qu'un module inactif). */
export async function exigerEditeur<S extends SessionOk>(session: S): Promise<S> {
  if (!(await estEditeur(session))) notFound();
  return session;
}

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
  home_score: number | null;
  away_score: number | null;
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
      "id, competition_id, kickoff_at, status, home_score, away_score, home_team_id, away_team_id, home_label, away_label, " +
        "home:teams!matches_home_team_id_fkey(name, flag), away:teams!matches_away_team_id_fkey(name, flag), stage:stages(name, position, knockout)",
    )
    .eq("competition_id", competition)
    .order("kickoff_at", { ascending: true })
    .returns<MatchEditeur[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Matchs dont le résultat est attendu (coup d'envoi passé, prévus ou en cours), par compétition. */
export async function lireNombresASaisir(): Promise<Map<string, number>> {
  const { data, error } = await (await pronos())
    .from("matches")
    .select("competition_id")
    .in("status", ["prevu", "en_cours"])
    .lte("kickoff_at", new Date().toISOString())
    .returns<{ competition_id: string }[]>();
  if (error) throw new Error(error.message);
  const n = new Map<string, number>();
  for (const m of data ?? []) n.set(m.competition_id, (n.get(m.competition_id) ?? 0) + 1);
  return n;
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
