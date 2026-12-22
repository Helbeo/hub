// Kollex (K4b) : notifications du jeu de la personne connectée. Repris de
// src/lib/notifications.ts de Kollex. Les notifications sont écrites par les fonctions SQL
// (kollex_private.notify) ; la base ne laisse lire que les siennes (RLS). Ici on complète
// seulement le nom des cartes offertes, pour un texte lisible.
import { estUuid } from "@/lib/commun-regles";
import type { SessionKollex } from "@/lib/kollex/game-data";
import { createClient } from "@/lib/supabase/server";

export type NotificationRow = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
};

const LIST_LIMIT = 50;

async function kollex() {
  return (await createClient()).schema("kollex");
}

export async function getUnreadCount(session: SessionKollex): Promise<number> {
  const { count } = await (await kollex())
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("org_id", session.membership.org_id)
    .eq("user_id", session.membership.user_id)
    .is("read_at", null);
  return count ?? 0;
}

export async function getNotifications(session: SessionKollex): Promise<NotificationRow[] | null> {
  const db = await kollex();
  const { data, error } = await db
    .from("notifications")
    .select("id, type, payload, read_at, created_at")
    .eq("org_id", session.membership.org_id)
    .eq("user_id", session.membership.user_id)
    .order("created_at", { ascending: false })
    .limit(LIST_LIMIT)
    .returns<NotificationRow[]>();
  if (error) return null;
  const rows = data ?? [];

  // Noms des cartes offertes par l'admin : cartes de ma collection (get_collection), sans
  // lire la table des cartes (catalogue commun + cartes du CSE).
  const cardIds = new Set(rows.filter((r) => r.type === "card_given").map((r) => r.payload.card_id).filter((v): v is string => typeof v === "string"));
  if (cardIds.size > 0) {
    const { data: col } = await db.rpc("get_collection", {});
    const names = new Map(
      ((col as { cards?: { card_id: string; name?: string }[] } | null)?.cards ?? []).map((c) => [c.card_id, c.name ?? ""]),
    );
    for (const r of rows) {
      if (r.type === "card_given" && typeof r.payload.card_id === "string") {
        r.payload = { ...r.payload, card_name: names.get(r.payload.card_id) ?? "" };
      }
    }
  }
  return rows;
}

/** Page vers laquelle mène une notification (null : pas de lien). Notifications d'admin (K5b) : vers le lot. */
export function notificationHref(type: string, payload: Record<string, unknown> = {}): string | null {
  switch (type) {
    case "gold_ticket_claimed":
    case "gold_ticket_ended":
      return estUuid(payload.ticket_id) ? `/kollex/admin/tickets-or/${payload.ticket_id}` : "/kollex/admin/tickets-or";
    case "gold_ticket_won":
    case "gold_ticket_delivered":
      return "/kollex/profil/lots";
    case "pack_granted":
    case "game_launched":
    case "token_awarded":
      return "/kollex";
    case "card_given":
      return "/kollex/collection";
    case "badge_awarded":
      return "/kollex/profil";
    case "miracle_picked":
    case "rarity_completed":
      return "/kollex/classement";
    case "trade_received":
    case "trade_accepted":
    case "trade_refused":
    case "trade_cancelled":
    case "trade_expired":
      return "/kollex/echanges";
    default:
      return null;
  }
}
