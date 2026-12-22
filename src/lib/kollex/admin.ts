// Kollex (K5a) : gestion du jeu par l'admin du CSE (pas d'admin propre à Kollex, décision du
// 13/12/2026). Lectures côté serveur avec la session de l'admin ; les écritures passent par les
// fonctions K2d (launch_game, update_settings, set_card_exclusion…), qui vérifient le rôle, le
// CSE et le module, et journalisent. Toute lecture de table filtre sur le CSE de la session,
// sauf le catalogue commun (cartes publiées, sans org_id : exception nommée).
import "server-only";
import { notFound } from "next/navigation";
import { estAdminDuCse } from "@/lib/session-state";
import { createClient } from "@/lib/supabase/server";
import { getRarities, type SessionKollex } from "@/lib/kollex/game-data";

/** Session admin du CSE (module actif), sinon « introuvable » (même réponse qu'un module inactif). */
export function exigerAdminKollex(session: SessionKollex): SessionKollex {
  if (!estAdminDuCse(session)) notFound();
  return session;
}

async function kollex() {
  return (await createClient()).schema("kollex");
}

export type EtatJeu = {
  launchedAt: string | null;
  tradesEnabled: boolean;
  collectionDeBase: boolean;
  /** Cartes tirables par rareté (catalogue non exclu + cartes validées du CSE). */
  tirables: Map<number, number>;
  totalTirables: number;
  membres: number;
};

/** Catalogue commun publié (sans org_id), carte par carte. */
export type CarteCatalogue = { id: string; number: string; name: string; category: string | null; rarity_id: number; image_path: string | null };

async function catalogue(): Promise<CarteCatalogue[]> {
  const { data, error } = await (await kollex())
    .from("cards")
    .select("id, number, name, category, rarity_id, image_path")
    .is("org_id", null)
    .eq("status", "published")
    .order("number")
    .returns<CarteCatalogue[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

async function exclusions(session: SessionKollex): Promise<Set<string>> {
  const { data, error } = await (await kollex())
    .from("card_exclusions")
    .select("card_id")
    .eq("org_id", session.membership.org_id)
    .returns<{ card_id: string }[]>();
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((e) => e.card_id));
}

async function cartesDuCse(session: SessionKollex): Promise<{ rarity_id: number }[]> {
  const { data, error } = await (await kollex())
    .from("cards")
    .select("rarity_id")
    .eq("org_id", session.membership.org_id)
    .eq("status", "validated")
    .returns<{ rarity_id: number }[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Tirables par rareté : même règle que kollex_private.drawable_cards (catalogue non exclu + cartes du CSE). */
function compterTirables(cat: CarteCatalogue[], exclues: Set<string>, duCse: { rarity_id: number }[]): Map<number, number> {
  const n = new Map<number, number>();
  for (const c of cat) if (!exclues.has(c.id)) n.set(c.rarity_id, (n.get(c.rarity_id) ?? 0) + 1);
  for (const c of duCse) n.set(c.rarity_id, (n.get(c.rarity_id) ?? 0) + 1);
  return n;
}

export async function lireEtatJeu(session: SessionKollex): Promise<EtatJeu> {
  const db = await kollex();
  const [etat, base, cat, exclues, duCse, membres] = await Promise.all([
    db.from("org_state").select("launched_at, trades_enabled").eq("org_id", session.membership.org_id).maybeSingle<{ launched_at: string | null; trades_enabled: boolean }>(),
    db.from("sets").select("id", { count: "exact", head: true }).eq("org_id", session.membership.org_id).eq("is_base", true),
    catalogue(),
    exclusions(session),
    cartesDuCse(session),
    (await createClient()).schema("platform").from("memberships").select("user_id", { count: "exact", head: true }).eq("org_id", session.membership.org_id),
  ]);
  const tirables = compterTirables(cat, exclues, duCse);
  return {
    launchedAt: etat.data?.launched_at ?? null,
    tradesEnabled: etat.data?.trades_enabled ?? true,
    collectionDeBase: (base.count ?? 0) > 0,
    tirables,
    totalTirables: [...tirables.values()].reduce((a, b) => a + b, 0),
    membres: membres.count ?? 0,
  };
}

export type RareteQuota = { id: number; code: string; name: string; symbol: string; points: number; min: number; kept: number };
export type CarteAdmin = CarteCatalogue & { excluded: boolean };

/** Écran « Catalogue » : cartes du catalogue, exclues ou non, et minimum restant par rareté. */
export async function lireCatalogueAdmin(session: SessionKollex): Promise<{ cartes: CarteAdmin[]; quotas: RareteQuota[] }> {
  const [cat, exclues, duCse, rarities, minimums] = await Promise.all([
    catalogue(),
    exclusions(session),
    cartesDuCse(session),
    getRarities(),
    lireMinimums(),
  ]);
  const tirables = compterTirables(cat, exclues, duCse);
  return {
    cartes: cat.map((c) => ({ ...c, excluded: exclues.has(c.id) })),
    quotas: rarities.map((r) => ({ id: r.id, code: r.code, name: r.name, symbol: r.symbol, points: r.points, min: minimums.get(r.id) ?? 0, kept: tirables.get(r.id) ?? 0 })),
  };
}

/** Minimum de cartes tirables à garder par rareté (barème commun, sans org_id). */
async function lireMinimums(): Promise<Map<number, number>> {
  const { data } = await (await kollex()).from("rarities").select("id, min_after_exclusion").returns<{ id: number; min_after_exclusion: number }[]>();
  return new Map((data ?? []).map((r) => [r.id, r.min_after_exclusion]));
}

// -----------------------------------------------------------------------------
// K5b : journal du jeu et signalements
// -----------------------------------------------------------------------------

export type LigneJournal = { id: string; action: string; details: Record<string, unknown>; created_at: string; actor_id: string | null };
export type FiltresJournal = { action: string; du: string; au: string; page: number };
export const JOURNAL_PAGE = 50;

/** Instant ISO du début (0 h) ou de la fin (24 h) d'un jour, heure de Paris. */
function bornesParis(jour: string, fin: boolean): string {
  const base = new Date(`${jour}T${fin ? "23:59:59.999" : "00:00:00"}Z`);
  const parisEnUtc = new Date(base.toLocaleString("en-US", { timeZone: "Europe/Paris" }) + " UTC");
  return new Date(base.getTime() - (parisEnUtc.getTime() - base.getTime())).toISOString();
}

/**
 * Journal du jeu : actions « kollex_* » du journal du HUB (platform.audit_log, lisible par les
 * admins de leur CSE seulement), les plus récentes d'abord, 50 par page. Noms cités (membres,
 * cartes, badges, lots) lus à part. `null` : lecture impossible.
 */
export async function lireJournal(
  session: SessionKollex,
  f: FiltresJournal,
): Promise<{ lignes: LigneJournal[]; suite: boolean; noms: { membres: Map<string, string>; cartes: Map<string, string>; badges: Map<string, string>; lots: Map<string, string> } } | null> {
  const supabase = await createClient();
  let q = supabase
    .schema("platform")
    .from("audit_log")
    .select("id, action, details, created_at, actor_id")
    .eq("org_id", session.membership.org_id)
    .like("action", "kollex\\_%")
    .order("created_at", { ascending: false })
    .range(f.page * JOURNAL_PAGE, f.page * JOURNAL_PAGE + JOURNAL_PAGE); // une ligne de plus : page suivante ?
  if (f.action) q = q.eq("action", f.action);
  if (f.du) q = q.gte("created_at", bornesParis(f.du, false));
  if (f.au) q = q.lte("created_at", bornesParis(f.au, true));
  const { data, error } = await q.returns<LigneJournal[]>();
  if (error) return null;
  const suite = (data ?? []).length > JOURNAL_PAGE;
  const lignes = (data ?? []).slice(0, JOURNAL_PAGE);

  const ids = (cle: string) => [...new Set(lignes.map((r) => r.details?.[cle]).filter((v): v is string => typeof v === "string"))];
  const db = supabase.schema("kollex");
  const vide = Promise.resolve({ data: [] as { id: string; name: string }[] });
  const [membres, cartes, badges, lots] = await Promise.all([
    supabase.schema("platform").from("memberships").select("user_id, display_name").eq("org_id", session.membership.org_id).returns<{ user_id: string; display_name: string }[]>(),
    // Cartes citées : catalogue commun (sans org_id) ou cartes du CSE (la RLS ne montre que celles-là).
    ids("card_id").length ? db.from("cards").select("id, name").in("id", ids("card_id")).returns<{ id: string; name: string }[]>() : vide,
    // Badges cités : de la plateforme (sans org_id) ou du CSE (la RLS ne montre que ceux-là).
    ids("badge_id").length ? db.from("badges").select("id, name").in("id", ids("badge_id")).returns<{ id: string; name: string }[]>() : vide,
    ids("ticket_id").length
      ? db.from("gold_tickets").select("id, name").eq("org_id", session.membership.org_id).in("id", ids("ticket_id")).returns<{ id: string; name: string }[]>()
      : vide,
  ]);
  const carte = (l: { id: string; name: string }[] | null) => new Map((l ?? []).map((x) => [x.id, x.name]));
  return {
    lignes,
    suite,
    noms: {
      membres: new Map((membres.data ?? []).map((m) => [m.user_id, m.display_name])),
      cartes: carte(cartes.data),
      badges: carte(badges.data),
      lots: carte(lots.data),
    },
  };
}

export type Signalement = { id: string; kind: string; message: string; page: string | null; status: string; created_at: string };

/** Mes signalements (50 derniers) ; la base ne montre à l'admin que les siens. */
export async function lireSignalements(session: SessionKollex): Promise<Signalement[]> {
  const { data } = await (await kollex())
    .from("feedback")
    .select("id, kind, message, page, status, created_at")
    .eq("org_id", session.membership.org_id)
    .eq("author_id", session.membership.user_id)
    .order("created_at", { ascending: false })
    .limit(50)
    .returns<Signalement[]>();
  return data ?? [];
}
