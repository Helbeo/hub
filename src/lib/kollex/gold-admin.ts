// Kollex (K5b) : ticket d'or côté admin, types et liens temporaires vers les images (bucket privé
// kollex-tickets-or, lu avec la session : politiques Storage de la migration 41).
import "server-only";
import { BUCKET_LOTS } from "@/lib/kollex/game-data";
import { createClient } from "@/lib/supabase/server";

export type AdminGoldTicket = {
  id: string;
  name: string;
  description: string | null;
  image_path: string | null;
  image_url?: string | null;
  stock: number;
  won: number;
  remaining: number;
  claimed: number;
  delivered: number;
  starts_at: string;
  ends_at: string;
  status: "upcoming" | "active" | "ended";
};

export type GoldWinner = {
  win_id: string;
  user_id: string | null;
  user_name: string | null;
  status: "won" | "claimed" | "delivered";
  won_at: string;
  claimed_at: string | null;
  delivered_at: string | null;
};

export async function signImages<T extends { image_path: string | null }>(items: T[]): Promise<(T & { image_url: string | null })[]> {
  const paths = items.flatMap((i) => (i.image_path ? [i.image_path] : []));
  const supabase = await createClient();
  const signed = paths.length ? (await supabase.storage.from(BUCKET_LOTS).createSignedUrls(paths, 3600)).data ?? [] : [];
  const urls = new Map(signed.map((s) => [s.path, s.signedUrl]));
  return items.map((i) => ({ ...i, image_url: i.image_path ? (urls.get(i.image_path) ?? null) : null }));
}

export const GOLD_STATUS_STYLE: Record<AdminGoldTicket["status"], string> = {
  upcoming: "bg-kl-surface-2 text-kl-text",
  active: "bg-kl-surface-2 text-kl-text",
  ended: "bg-kl-surface-2 text-kl-muted",
};
