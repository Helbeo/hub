"use server";

// Kollex (K5a) : actions de l'admin du CSE, reprises de Kollex (admin/lancement, catalogue,
// reglages). Chaque action vérifie la garde du module et le rôle admin, puis appelle la fonction
// K2d avec la session : la base refait tous les contrôles (rôle, CSE, module, minimum par
// rareté) et journalise (actions « kollex_* » du journal du HUB).
import { getModuleSession } from "@/lib/modules";
import { estAdminDuCse } from "@/lib/session-state";
import { createClient } from "@/lib/supabase/server";
import { T } from "@/lib/kollex/textes";

const BUSINESS_CODES = new Set(["P0001", "42501"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Resultat = { ok: true } | { ok: false; error: string };

function versResultat(error: { code: string; message: string } | null): Resultat {
  if (!error) return { ok: true };
  return { ok: false, error: BUSINESS_CODES.has(error.code) ? error.message : T.paquet.erreurReseau };
}

/** Lancement du jeu : définitif, vérifié et journalisé par la base (launch_game). */
export async function launchGameAction(): Promise<Resultat> {
  const session = await getModuleSession("kollex");
  if (!session) return { ok: false, error: T.paquet.erreurReseau };
  if (!estAdminDuCse(session)) return { ok: false, error: T.paquet.erreurReseau };
  const { error } = await (await createClient()).schema("kollex").rpc("launch_game");
  return versResultat(error);
}

/** Exclure / réintégrer une carte du catalogue, dans la limite du minimum par rareté (set_card_exclusion). */
export async function setExclusionAction(cardId: string, excluded: boolean): Promise<Resultat> {
  const session = await getModuleSession("kollex");
  if (!session) return { ok: false, error: T.paquet.erreurReseau };
  if (!estAdminDuCse(session)) return { ok: false, error: T.paquet.erreurReseau };
  if (typeof cardId !== "string" || !UUID.test(cardId) || typeof excluded !== "boolean") return { ok: false, error: T.paquet.erreurReseau };
  const { error } = await (await createClient()).schema("kollex").rpc("set_card_exclusion", { p_card_id: cardId, p_excluded: excluded });
  return versResultat(error);
}

/** Échanges ouverts ou non dans le CSE ; les fermer annule les offres en attente (update_settings). */
export async function setTradesEnabledAction(enabled: boolean): Promise<Resultat> {
  const session = await getModuleSession("kollex");
  if (!session) return { ok: false, error: T.paquet.erreurReseau };
  if (!estAdminDuCse(session)) return { ok: false, error: T.paquet.erreurReseau };
  if (typeof enabled !== "boolean") return { ok: false, error: T.paquet.erreurReseau };
  const { error } = await (await createClient()).schema("kollex").rpc("update_settings", { p_settings: { trades_enabled: enabled } });
  return versResultat(error);
}
