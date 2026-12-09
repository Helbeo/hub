// Brique « Mes avantages » (migration 26) : lectures côté serveur. Tout est lu sous RLS
// (membres du CSE, module actif) et filtré en plus sur le CSE de la session (règle de
// CLAUDE.md : un super-admin voit tous les CSE). Les appelants ont déjà vérifié la session
// (exigerModule, getModuleSession ou exigerAdmin + module actif).
import "server-only";
import type { Session } from "@/lib/session";
import { AVANTAGES_ACCUEIL, estValable, type Avantage } from "@/lib/avantages-regles";
import { aujourdhuiParis } from "@/lib/invitations";
import { getModuleSession } from "@/lib/modules";
import { createClient } from "@/lib/supabase/server";

type SessionOk = Extract<Session, { kind: "ok" }>;

const COLONNES = "id, title, category, description, promo_code, url, valid_until, created_at";

async function schema() {
  return (await createClient()).schema("avantages");
}

/** Tous les avantages du CSE, les plus récents d'abord (expirés compris : l'admin les voit). */
export async function tousLesAvantages(session: SessionOk): Promise<Avantage[]> {
  const db = await schema();
  const { data, error } = await db
    .from("offers")
    .select(COLONNES)
    .eq("org_id", session.membership.org_id)
    .order("created_at", { ascending: false })
    .returns<Avantage[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Avantages encore valables aujourd'hui (heure de Paris), pour les salariés. */
export async function avantagesValables(session: SessionOk): Promise<Avantage[]> {
  const aujourdhui = aujourdhuiParis(new Date());
  return (await tousLesAvantages(session)).filter((a) => estValable(a, aujourdhui));
}

/** Accueil : les derniers avantages valables et leur nombre total. */
export async function avantagesAccueil(session: SessionOk): Promise<{ derniers: Avantage[]; total: number }> {
  const valables = await avantagesValables(session);
  return { derniers: valables.slice(0, AVANTAGES_ACCUEIL), total: valables.length };
}

/** Un avantage du CSE (administration) ; null s'il n'existe pas ou n'est pas de ce CSE. */
export async function avantageDuCse(session: SessionOk, id: string): Promise<Avantage | null> {
  const db = await schema();
  const { data, error } = await db
    .from("offers")
    .select(COLONNES)
    .eq("org_id", session.membership.org_id)
    .eq("id", id)
    .maybeSingle<Avantage>();
  if (error) throw new Error(error.message);
  return data;
}

/** La brique est-elle active pour le CSE de la session ? (pages et actions de /admin/avantages) */
export async function briqueActive(): Promise<boolean> {
  return Boolean(await getModuleSession("avantages"));
}
