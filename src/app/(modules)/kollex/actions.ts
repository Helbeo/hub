"use server";

// Kollex (K4a) : actions du joueur, reprises de Kollex (paquet/actions.ts, jetons/actions.ts,
// badges/actions.ts). Chaque action vérifie la garde du module, puis appelle la fonction K2
// avec la session du compte : la base fait tous les contrôles (CSE, module, règles du jeu).
import { getModuleSession } from "@/lib/modules";
import { createClient } from "@/lib/supabase/server";
import { withGoldImages, type PackSummary, type Today, type UnseenBadge } from "@/lib/kollex/game-data";
import { T } from "@/lib/kollex/textes";

export type OpenPackResult =
  | { ok: true; pack: PackSummary; tokenAwarded: boolean; unseenBadges: UnseenBadge[] }
  | { ok: false; error: string; existingPackId?: string | null };

// Erreurs « métier » levées par les fonctions SQL (messages en français).
const BUSINESS_CODES = new Set(["P0001", "42501"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Ouverture d'un paquet (du jour si grantId est vide, sinon un paquet bonus) : la base tire et
 * enregistre les cartes (open_pack), puis renvoie le récapitulatif (get_pack). Le navigateur
 * ne fait que révéler.
 */
export async function openPackAction(grantId: string | null): Promise<OpenPackResult> {
  const session = await getModuleSession("kollex");
  if (!session) return { ok: false, error: T.paquet.erreurReseau };
  if (grantId !== null && (typeof grantId !== "string" || !UUID.test(grantId))) return { ok: false, error: T.paquet.bonusIndisponible };

  const supabase = await createClient();
  const db = supabase.schema("kollex");
  const { data, error } = await db.rpc("open_pack", grantId ? { p_grant_id: grantId } : {});
  if (error) {
    // Paquet du jour déjà ouvert : on propose de le revoir.
    let existingPackId: string | null = null;
    if (!grantId) {
      const { data: today } = await db.rpc("get_today");
      existingPackId = (today as { daily_pack?: { pack_id: string | null } } | null)?.daily_pack?.pack_id ?? null;
    }
    return { ok: false, error: BUSINESS_CODES.has(error.code) ? error.message : T.paquet.erreurReseau, existingPackId };
  }
  const { pack_id: packId, token_awarded: tokenAwarded } = data as { pack_id: string; token_awarded: boolean };
  const { data: pack, error: readError } = await db.rpc("get_pack", { p_pack_id: packId });
  if (readError) return { ok: false, error: T.paquet.erreurReseau };
  // Badges gagnés avec ce paquet (ou pas encore vus) : pop-up après l'ouverture.
  const today = (await db.rpc("get_today")).data as Today | null;
  const unseenBadges = today?.launched ? today.unseen_badges : [];
  return { ok: true, pack: await withGoldImages(supabase, pack as PackSummary), tokenAwarded: Boolean(tokenAwarded), unseenBadges };
}

/** Échange de jetons contre un paquet bonus : la base vérifie le solde (redeem_tokens). */
export async function redeemAction(): Promise<{ ok: true; grantId: string } | { ok: false; error: string }> {
  const session = await getModuleSession("kollex");
  if (!session) return { ok: false, error: T.paquet.erreurReseau };
  const supabase = await createClient();
  const { data, error } = await supabase.schema("kollex").rpc("redeem_tokens");
  if (error) return { ok: false, error: BUSINESS_CODES.has(error.code) ? error.message : T.paquet.erreurReseau };
  return { ok: true, grantId: (data as { grant_id: string }).grant_id };
}

/** Pop-up surprise : le badge est marqué « vu » par la base (mes badges uniquement). */
export async function markBadgeSeenAction(badgeId: string): Promise<{ ok: boolean }> {
  const session = await getModuleSession("kollex");
  if (!session) return { ok: false };
  if (typeof badgeId !== "string" || !UUID.test(badgeId)) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.schema("kollex").rpc("mark_badge_seen", { p_badge_id: badgeId });
  return { ok: !error };
}

/** Marquer mes notifications comme lues (toutes si ids est null ; la base ne touche qu'aux miennes). */
export async function markNotificationsReadAction(ids: string[] | null): Promise<{ ok: boolean }> {
  const session = await getModuleSession("kollex");
  if (!session) return { ok: false };
  if (ids !== null && (!Array.isArray(ids) || ids.length > 100 || !ids.every((i) => typeof i === "string" && UUID.test(i)))) return { ok: false };
  const { error } = await (await createClient()).schema("kollex").rpc("mark_notifications_read", { p_ids: ids });
  return { ok: !error };
}
