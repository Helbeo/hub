// Kollex (K4c) : lectures des échanges côté serveur (session du joueur), reprises de
// src/lib/trades.ts de Kollex. Rien n'est décidé ici : les fonctions SQL K2 disent ce qui est
// possible et pourquoi (CSE, module, règles d'échange).
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type TradeCard = {
  instance_id: string;
  card_id: string;
  number: string;
  name: string;
  image_path: string | null;
  rarity_id: number;
};

export type Trade = {
  id: string;
  status: "pending" | "accepted" | "refused" | "cancelled" | "expired";
  direction: "sent" | "received";
  created_at: string;
  expires_at: string;
  resolved_at: string | null;
  other: { id: string; display_name: string } | null;
  give: TradeCard | null;
  get: TradeCard | null;
};

export type Trades = {
  trades_enabled: boolean;
  next_offer_at: string | null;
  received: Trade[];
  sent: Trade[];
  history: Trade[];
};

export type TradeStatus = {
  trades_enabled: boolean;
  offer_sent_today: boolean;
  next_offer_at: string | null;
  received_pending: number;
};

export type TradeOptions = {
  owner: { id: string; display_name: string };
  requested: Omit<TradeCard, "instance_id"> & { instance_id: string | null };
  blocked: { code: "trades_disabled" | "not_tradable" | "locked" | "offer_sent" | "weekly_limit"; message: string } | null;
  next_offer_at: string | null;
  my_cards: (TradeCard & { copies_free: number })[];
};

async function kollex() {
  return (await createClient()).schema("kollex");
}

export const getTradeStatus = cache(async (): Promise<TradeStatus | null> => {
  const { data, error } = await (await kollex()).rpc("get_trade_status");
  return error ? null : (data as TradeStatus);
});

export async function getTrades(): Promise<Trades | { error: string }> {
  const { data, error } = await (await kollex()).rpc("get_trades");
  if (error) return { error: error.message };
  return data as Trades;
}

export async function getTradeOptions(ownerId: string, cardId: string): Promise<TradeOptions | { error: string }> {
  const { data, error } = await (await kollex()).rpc("get_trade_options", { p_owner: ownerId, p_card_id: cardId });
  if (error) return { error: error.message };
  return data as TradeOptions;
}
