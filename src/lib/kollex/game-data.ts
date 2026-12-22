// Kollex (K4a) : lectures du jeu côté serveur, avec la session du joueur (jamais la clé secrète).
// Repris de src/lib/game-data.ts de Kollex, branché sur les fonctions K2 du schéma `kollex`.
// Les données viennent telles quelles des fonctions SQL, qui vérifient encore le CSE et le
// module : rien n'est calculé ici. Les lectures directes de tables filtrent sur le CSE de la
// session (règle de CLAUDE.md, tests/unit/lectures-cse.test.ts), sauf le barème des raretés,
// commun à tous les CSE (exception nommée).
// Pas de cache « par joueur » (retouche 10 de Kollex) : pages dynamiques, comme les autres
// modules du HUB.
import { cache } from "react";
import type { Session } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { Rarity } from "@/lib/kollex/cards";

/** Session « ok » d'un membre d'un CSE où Kollex est actif (exigerModule("kollex")). */
export type SessionKollex = Extract<Session, { kind: "ok" }>;

type Client = Awaited<ReturnType<typeof createClient>>;

/** Bucket privé des images des lots (ticket d'or) : lien temporaire, lu avec la session. */
export const BUCKET_LOTS = "kollex-tickets-or";
const DUREE_LIEN_LOT_S = 3600;

export type PackCard =
  | {
      position: number;
      gold_ticket: true;
      win_id: string | null;
      name: string;
      description: string | null;
      image_path: string | null;
      /** Lien temporaire vers l'image du lot (bucket privé), ajouté côté serveur. */
      image_url?: string | null;
    }
  | {
      position: number;
      gold_ticket?: false;
      card_id: string;
      instance_id: string | null;
      number: string;
      name: string;
      category: string | null;
      rarity_id: number;
      image_path: string | null;
      is_new: boolean;
    };

export type PackSummary = {
  pack_id: string;
  kind: "daily" | "bonus";
  is_god: boolean;
  opened_at: string;
  paris_day: string;
  cards: PackCard[];
};

export type UnseenBadge = { badge_id: string; name: string; icon: string | null; description: string | null; is_secret: boolean };

export type Today =
  | { launched: false; server_now: string }
  | {
      launched: true;
      server_now: string;
      paris_day: string;
      next_reset_at: string;
      daily_pack: { opened: boolean; pack_id: string | null };
      bonus_packs: { grant_id: string; reason: "admin" | "tokens"; expires_at: string | null }[];
      quests: { code: string; label: string; done: boolean }[];
      tokens: { balance: number; per_pack: number; awarded_today: boolean };
      miracle: {
        done: boolean;
        card: { card_id: string; number: string; name: string; rarity_id: number; image_path: string | null; from_name: string | null } | null;
      };
      unseen_badges: (UnseenBadge & { obtained_at: string })[];
    };

/** Client de session, schéma `kollex`. */
async function kollex() {
  return (await createClient()).schema("kollex");
}

/**
 * Arrivée du joueur : présence, série, quête « Se connecter », jeton du jour (record_login).
 * Une seule fois par requête ; renvoie si le jeu est lancé dans le CSE.
 */
export const recordLogin = cache(async (): Promise<{ launched: boolean }> => {
  const { data, error } = await (await kollex()).rpc("record_login");
  if (error) throw new Error(error.message);
  return { launched: Boolean((data as { launched?: boolean } | null)?.launched) };
});

/** Barème des raretés (symbole, nom, points), commun à tous les CSE. */
export const getRarities = cache(async (): Promise<Rarity[]> => {
  const { data, error } = await (await kollex()).from("rarities").select("id, code, name, symbol, points, tradable").order("id");
  if (error) throw new Error(error.message);
  return (data ?? []) as Rarity[];
});

/**
 * État du jour du joueur (get_today). La connexion du jour est enregistrée d'abord :
 * sinon la quête « Se connecter » pourrait apparaître « à faire ».
 */
export const getToday = cache(async (): Promise<Today> => {
  await recordLogin();
  const { data, error } = await (await kollex()).rpc("get_today");
  if (error) throw new Error(error.message);
  return data as Today;
});

/** Récapitulatif d'un de mes paquets (get_pack), ou le message d'erreur de la base. */
export async function getPack(packId: string): Promise<{ pack: PackSummary } | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.schema("kollex").rpc("get_pack", { p_pack_id: packId });
  if (error) return { error: error.message };
  return { pack: await withGoldImages(supabase, data as PackSummary) };
}

/** Ajoute le lien temporaire de l'image du lot gagné (bucket privé, lu avec la session du joueur). */
export async function withGoldImages(supabase: Client, pack: PackSummary): Promise<PackSummary> {
  const paths = pack.cards.flatMap((c) => (c.gold_ticket && c.image_path ? [c.image_path] : []));
  if (paths.length === 0) return pack;
  const { data } = await supabase.storage.from(BUCKET_LOTS).createSignedUrls(paths, DUREE_LIEN_LOT_S);
  const urls = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return { ...pack, cards: pack.cards.map((c) => (c.gold_ticket && c.image_path ? { ...c, image_url: urls.get(c.image_path) ?? null } : c)) };
}

/** Paquet ouvert avec un de mes paquets bonus (s'il a déjà servi). */
export async function packOfGrant(session: SessionKollex, grantId: string): Promise<string | null> {
  const { data } = await (await kollex())
    .from("pack_grants")
    .select("pack_id")
    .eq("org_id", session.membership.org_id)
    .eq("user_id", session.membership.user_id)
    .eq("id", grantId)
    .maybeSingle<{ pack_id: string | null }>();
  return data?.pack_id ?? null;
}

// -----------------------------------------------------------------------------
// Collection, classement, fil de l'accueil
// -----------------------------------------------------------------------------

export type CollectionCard = {
  card_id: string;
  number: string;
  category: string;
  rarity_id: number;
  copies: number;
  // Seulement pour les cartes possédées :
  name?: string;
  image_path?: string | null;
  first_obtained_at?: string | null;
};

export type Collection = {
  user: { id: string; display_name: string; avatar_url: string | null; is_me: boolean };
  owned_count: number;
  total_count: number;
  by_rarity: { rarity_id: number; owned: number; total: number }[];
  cards: CollectionCard[];
};

/** Classeur d'un joueur de mon CSE (moi par défaut), ou le message d'erreur de la base. */
export async function getCollection(userId?: string): Promise<{ collection: Collection } | { error: string }> {
  const { data, error } = await (await kollex()).rpc("get_collection", userId ? { p_user: userId } : {});
  if (error) return { error: error.message };
  return { collection: data as Collection };
}

export type LeaderboardRow = {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  distinct_cards: number;
  card_points: number;
  bonus_points: number;
  score: number;
  rank: number;
};

/** Classement « Ce mois-ci » du CSE (get_monthly_leaderboard), déjà trié par rang. */
export async function getMonthlyLeaderboard(): Promise<LeaderboardRow[]> {
  const { data, error } = await (await kollex()).rpc("get_monthly_leaderboard");
  if (error) throw new Error(error.message);
  return (data ?? []) as LeaderboardRow[];
}

export type ActivityItem = {
  user_id: string;
  display_name: string;
  is_me: boolean;
  card_id: string;
  number: string;
  name: string;
  image_path: string | null;
  rarity_id: number;
  reason: "pack" | "miracle" | "trade";
  at: string;
};

/**
 * Dernières belles trouvailles du CSE (get_cse_activity). Liste vide en cas d'erreur :
 * le fil est un bonus de l'accueil, il ne doit jamais l'empêcher de s'afficher.
 */
export async function getCseActivity(): Promise<ActivityItem[]> {
  const { data, error } = await (await kollex()).rpc("get_cse_activity", { p_limit: 6 });
  if (error) return [];
  return (data ?? []) as ActivityItem[];
}

// -----------------------------------------------------------------------------
// K4b : classement général, badges, profil, réglages, cartes verrouillées
// -----------------------------------------------------------------------------

/** Classement général du CSE (get_leaderboard), déjà trié par rang. */
export const getLeaderboard = cache(async (): Promise<LeaderboardRow[]> => {
  const { data, error } = await (await kollex()).rpc("get_leaderboard");
  if (error) throw new Error(error.message);
  return (data ?? []) as LeaderboardRow[];
});

/** Réglages du jeu visibles des joueurs (get_settings ; jamais la chance du ticket d'or). */
export type Settings = {
  tokens_per_pack: number;
  trade_ttl_hours: number;
  miracle_offer_size: number;
  miracle_window_hours: number;
  miracle_bonus_points: number;
  rarity_complete_bonus_points: number;
  trades_enabled: boolean;
  launched: boolean;
};

export const getSettings = cache(async (): Promise<Settings> => {
  const { data, error } = await (await kollex()).rpc("get_settings");
  if (error) throw new Error(error.message);
  return data as Settings;
});

/** Nombre de badges obtenus par joueur du CSE. */
export const getBadgeCounts = cache(async (session: SessionKollex): Promise<Map<string, number>> => {
  const { data, error } = await (await kollex())
    .from("user_badges")
    .select("user_id")
    .eq("org_id", session.membership.org_id)
    .returns<{ user_id: string }[]>();
  if (error) throw new Error(error.message);
  const counts = new Map<string, number>();
  for (const r of data ?? []) counts.set(r.user_id, (counts.get(r.user_id) ?? 0) + 1);
  return counts;
});

export type PlayerBadge = {
  badge_id: string;
  obtained_at: string;
  /** null : badge secret que je n'ai pas (nom et icône cachés par la base). */
  badge: { name: string; icon: string | null; description: string | null; is_secret: boolean } | null;
};

/** Badges obtenus par un joueur de mon CSE. */
export async function getPlayerBadges(session: SessionKollex, userId: string): Promise<PlayerBadge[]> {
  const { data, error } = await (await kollex())
    .from("user_badges")
    .select("badge_id, obtained_at, badge:badges(name, icon, description, is_secret)")
    .eq("org_id", session.membership.org_id)
    .eq("user_id", userId)
    .order("obtained_at")
    .returns<PlayerBadge[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

export type BadgeInfo = { id: string; name: string; icon: string | null; description: string | null; is_secret: boolean };

/**
 * Badges de mon profil : obtenus (avec date), non secrets pas encore obtenus, et le nombre
 * de badges secrets restants (secret_badges_remaining). Badges de la plateforme (communs à
 * tous les CSE, sans org_id : exception nommée) et badges de mon CSE. Un badge secret non
 * obtenu n'est jamais lu : la base le cache.
 */
export async function getMyBadges(
  session: SessionKollex,
): Promise<{ obtained: (BadgeInfo & { obtained_at: string })[]; locked: BadgeInfo[]; secretsLeft: number }> {
  const db = await kollex();
  const colonnes = "id, name, icon, description, is_secret, created_at";
  const [plateforme, duCse, mine, secrets] = await Promise.all([
    db.from("badges").select(colonnes).is("org_id", null).eq("active", true).returns<(BadgeInfo & { created_at: string })[]>(),
    db.from("badges").select(colonnes).eq("org_id", session.membership.org_id).eq("active", true).returns<(BadgeInfo & { created_at: string })[]>(),
    db
      .from("user_badges")
      .select("badge_id, obtained_at")
      .eq("org_id", session.membership.org_id)
      .eq("user_id", session.membership.user_id)
      .returns<{ badge_id: string; obtained_at: string }[]>(),
    db.rpc("secret_badges_remaining"),
  ]);
  const got = new Map((mine.data ?? []).map((r) => [r.badge_id, r.obtained_at]));
  const badges = [...(plateforme.data ?? []), ...(duCse.data ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return {
    obtained: badges
      .filter((b) => got.has(b.id))
      .map((b) => ({ ...b, obtained_at: got.get(b.id)! }))
      .sort((a, b) => a.obtained_at.localeCompare(b.obtained_at)),
    locked: badges.filter((b) => !got.has(b.id) && !b.is_secret),
    secretsLeft: (secrets.data as number | null) ?? 0,
  };
}

/** Nombre de paquets que j'ai ouverts (du jour, bonus, god packs ; la pioche miracle n'en est pas un). */
export async function getMyPacksOpened(session: SessionKollex): Promise<number> {
  const { count } = await (await kollex())
    .from("pack_openings")
    .select("id", { count: "exact", head: true })
    .eq("org_id", session.membership.org_id)
    .eq("user_id", session.membership.user_id);
  return count ?? 0;
}

export type LockedCard = { card_id: string; locked: number; copies: number };

/** Cartes engagées dans une offre d'échange en attente, d'un joueur de mon CSE (moi par défaut). */
export async function getLockedCards(userId?: string): Promise<LockedCard[]> {
  const { data, error } = await (await kollex()).rpc("get_locked_cards", userId ? { p_user: userId } : {});
  return error ? [] : ((data ?? []) as LockedCard[]);
}

// -----------------------------------------------------------------------------
// K4c : pioche miracle
// -----------------------------------------------------------------------------

export type MiracleCard = { position: number; card_id: string; number: string; name: string; rarity_id: number; image_path: string | null };
export type MiracleOffer = {
  paris_day: string;
  already_picked: boolean;
  packs: { pack_id: string; owner_id: string; owner_name: string; cards: MiracleCard[] }[];
};

/** Paquets de collègues proposés aujourd'hui (miracle_offer), ou le message d'erreur de la base. */
export async function getMiracleOffer(): Promise<{ offer: MiracleOffer } | { error: string }> {
  const { data, error } = await (await kollex()).rpc("miracle_offer");
  if (error) return { error: error.message };
  return { offer: data as MiracleOffer };
}
