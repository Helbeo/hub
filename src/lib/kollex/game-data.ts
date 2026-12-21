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
