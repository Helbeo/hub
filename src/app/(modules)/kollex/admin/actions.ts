"use server";

// Kollex (K5a, K5b) : actions de l'admin du CSE, reprises de Kollex (lancement, catalogue,
// réglages, cadeaux, tickets d'or, badges, signaler). Chaque action vérifie la garde du module et le rôle admin, puis appelle la fonction
// K2d avec la session : la base refait tous les contrôles (rôle, CSE, module, minimum par
// rareté) et journalise (actions « kollex_* » du journal du HUB).
import { estUuid, typeImage, TYPE_MIME } from "@/lib/commun-regles";
import { BUCKET_LOTS } from "@/lib/kollex/game-data";
import { getModuleSession } from "@/lib/modules";
import { estAdminDuCse } from "@/lib/session-state";
import { createClient } from "@/lib/supabase/server";
import { T } from "@/lib/kollex/textes";

const BUSINESS_CODES = new Set(["P0001", "42501"]);
type Resultat = { ok: true } | { ok: false; error: string };
type Echec = { ok: false; error: string };
type Envoi = { ok: true; granted: number } | Echec;
type Creation = { ok: true; ticketId: string } | Echec;
type CreationBadge = { ok: true; awarded: number } | Echec;
type Detenteurs = { ok: true; holders: string[] } | Echec;
type Attribution = { ok: true; awarded: number; errors: string[] } | Echec;

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const IMAGE_MAX_OCTETS = 3 * 1024 * 1024; // limite des Server Actions : 4 Mo (next.config.ts)
const echec = (): Echec => ({ ok: false, error: T.paquet.erreurReseau });

function versResultat(error: { code: string; message: string } | null): Resultat {
  if (!error) return { ok: true };
  return refus(error);
}

function refus(error: { code: string; message: string }): Echec {
  return { ok: false, error: BUSINESS_CODES.has(error.code) ? error.message : T.paquet.erreurReseau };
}

async function kollex() {
  return (await createClient()).schema("kollex");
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
  if (!estUuid(cardId) || typeof excluded !== "boolean") return { ok: false, error: T.paquet.erreurReseau };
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

// -----------------------------------------------------------------------------
// K5b : cadeaux
// -----------------------------------------------------------------------------

/** Paquet bonus pour un membre, ou pour tout le CSE (userId null), à ouvrir avant la fin du jour choisi (heure de Paris). */
export async function grantPackAction(userId: string | null, expiryDate: string): Promise<Envoi> {
  const session = await getModuleSession("kollex");
  if (!session) return echec();
  if (!estAdminDuCse(session)) return echec();
  if ((userId !== null && !estUuid(userId)) || typeof expiryDate !== "string" || !JOUR.test(expiryDate)) return echec();
  const { data, error } = await (await kollex()).rpc("grant_pack", { p_user: userId, p_expires_at: `${expiryDate} 23:59:59 Europe/Paris` });
  if (error) return refus(error);
  return { ok: true, granted: (data as { granted: number }).granted };
}

/** Offrir une carte tirable du CSE à un membre (give_card). */
export async function giveCardAction(userId: string, cardId: string): Promise<Resultat> {
  const session = await getModuleSession("kollex");
  if (!session) return echec();
  if (!estAdminDuCse(session)) return echec();
  if (!estUuid(userId) || !estUuid(cardId)) return echec();
  const { error } = await (await kollex()).rpc("give_card", { p_user: userId, p_card_id: cardId });
  return versResultat(error);
}

// -----------------------------------------------------------------------------
// K5b : tickets d'or
// -----------------------------------------------------------------------------

/**
 * Création d'un lot. L'image (facultative) est contrôlée d'après son contenu puis déposée par le
 * serveur dans le dossier du CSE du bucket privé (politique Storage : admin du CSE, Kollex actif) ;
 * elle est retirée si la base refuse le lot. Dates : jours (AAAA-MM-JJ), début 0 h, fin 23 h 59, Paris.
 */
export async function createGoldTicketAction(formData: FormData): Promise<Creation> {
  const session = await getModuleSession("kollex");
  if (!session) return echec();
  if (!estAdminDuCse(session)) return echec();
  const champ = (k: string) => (typeof formData.get(k) === "string" ? String(formData.get(k)) : "");
  const startDay = champ("startDay");
  const endDay = champ("endDay");
  const stock = Number(champ("stock"));
  if (!JOUR.test(startDay) || !JOUR.test(endDay) || !Number.isInteger(stock)) return echec();
  const supabase = await createClient();

  let image: string | null = null;
  const fichier = formData.get("image");
  if (fichier instanceof File && fichier.size > 0) {
    if (fichier.size > IMAGE_MAX_OCTETS) return { ok: false, error: T.ticketsOr.imageTropLourde };
    const octets = new Uint8Array(await fichier.arrayBuffer());
    const type = typeImage(octets);
    if (!type) return { ok: false, error: T.ticketsOr.imageFormat };
    image = `${session.membership.org_id}/${crypto.randomUUID()}.${type}`;
    const depot = await supabase.storage.from(BUCKET_LOTS).upload(image, octets, { contentType: TYPE_MIME[type], upsert: false });
    if (depot.error) return { ok: false, error: T.ticketsOr.imageEchec };
  }

  const { data, error } = await supabase.schema("kollex").rpc("create_gold_ticket", {
    p_name: champ("name"),
    p_description: champ("description"),
    p_image_path: image,
    p_stock: stock,
    p_starts_at: `${startDay} 00:00:00 Europe/Paris`,
    p_ends_at: `${endDay} 23:59:59 Europe/Paris`,
  });
  if (error) {
    if (image) await supabase.storage.from(BUCKET_LOTS).remove([image]);
    return refus(error);
  }
  return { ok: true, ticketId: (data as { ticket_id: string }).ticket_id };
}

/** Lot remis au gagnant, qui est prévenu (mark_gold_delivered). */
export async function markGoldDeliveredAction(winId: string): Promise<Resultat> {
  const session = await getModuleSession("kollex");
  if (!session) return echec();
  if (!estAdminDuCse(session)) return echec();
  if (!estUuid(winId)) return echec();
  const { error } = await (await kollex()).rpc("mark_gold_delivered", { p_win_id: winId });
  return versResultat(error);
}

/** Prolonger un lot terminé dont il reste du stock, jusqu'à la fin du jour choisi (extend_gold_ticket). */
export async function extendGoldTicketAction(ticketId: string, endDay: string): Promise<Resultat> {
  const session = await getModuleSession("kollex");
  if (!session) return echec();
  if (!estAdminDuCse(session)) return echec();
  if (!estUuid(ticketId) || typeof endDay !== "string" || !JOUR.test(endDay)) return echec();
  const { error } = await (await kollex()).rpc("extend_gold_ticket", { p_ticket_id: ticketId, p_new_end: `${endDay} 23:59:59 Europe/Paris` });
  return versResultat(error);
}

// -----------------------------------------------------------------------------
// K5b : badges du CSE
// -----------------------------------------------------------------------------

/** Badge du CSE, manuel ou automatique (condition vérifiée par la base, attribué tout de suite à ceux qui la remplissent). */
export async function createBadgeAction(input: {
  name: string;
  icon: string;
  description: string;
  kind: "manual" | "auto";
  condition: { type: string; value: unknown } | null;
  isSecret: boolean;
}): Promise<CreationBadge> {
  const session = await getModuleSession("kollex");
  if (!session) return echec();
  if (!estAdminDuCse(session)) return echec();
  if (!input || typeof input.name !== "string" || typeof input.icon !== "string" || typeof input.description !== "string") return echec();
  if ((input.kind !== "manual" && input.kind !== "auto") || typeof input.isSecret !== "boolean") return echec();
  const { data, error } = await (await kollex()).rpc("create_org_badge", {
    p_name: input.name,
    p_icon: input.icon,
    p_description: input.description,
    p_kind: input.kind,
    p_condition: input.kind === "auto" ? input.condition : null,
    p_is_secret: input.isSecret,
  });
  if (error) return refus(error);
  return { ok: true, awarded: (data as { awarded: number }).awarded };
}

/** Désactiver / réactiver un badge du CSE (set_badge_active). */
export async function setBadgeActiveAction(badgeId: string, active: boolean): Promise<Resultat> {
  const session = await getModuleSession("kollex");
  if (!session) return echec();
  if (!estAdminDuCse(session)) return echec();
  if (!estUuid(badgeId) || typeof active !== "boolean") return echec();
  const { error } = await (await kollex()).rpc("set_badge_active", { p_badge_id: badgeId, p_active: active });
  return versResultat(error);
}

/** Membres qui ont déjà le badge (get_badge_holders). */
export async function badgeHoldersAction(badgeId: string): Promise<Detenteurs> {
  const session = await getModuleSession("kollex");
  if (!session) return echec();
  if (!estAdminDuCse(session)) return echec();
  if (!estUuid(badgeId)) return echec();
  const { data, error } = await (await kollex()).rpc("get_badge_holders", { p_badge_id: badgeId });
  if (error) return refus(error);
  return { ok: true, holders: (data ?? []) as string[] };
}

/** Attribue un badge manuel à plusieurs membres, un par un (chaque attribution est vérifiée par la base). */
export async function awardBadgeAction(badgeId: string, userIds: string[]): Promise<Attribution> {
  const session = await getModuleSession("kollex");
  if (!session) return echec();
  if (!estAdminDuCse(session)) return echec();
  if (!estUuid(badgeId) || !Array.isArray(userIds) || !userIds.every(estUuid)) return echec();
  const db = await kollex();
  let awarded = 0;
  const errors: string[] = [];
  for (const userId of userIds.slice(0, 500)) {
    const { error } = await db.rpc("award_badge", { p_user: userId, p_badge_id: badgeId });
    if (error) errors.push(refus(error).error);
    else awarded += 1;
  }
  if (awarded === 0 && errors.length > 0) return { ok: false, error: errors[0] };
  return { ok: true, awarded, errors: [...new Set(errors)] };
}

// -----------------------------------------------------------------------------
// K5b : signaler (retours de l'admin vers l'équipe de la plateforme)
// -----------------------------------------------------------------------------

/** Bug, idée ou modification : la base vérifie le rôle, le contenu et la limite du jour (submit_feedback). */
export async function submitFeedbackAction(kind: string, message: string, page: string, userAgent: string): Promise<Resultat> {
  const session = await getModuleSession("kollex");
  if (!session) return echec();
  if (!estAdminDuCse(session)) return echec();
  if (typeof kind !== "string" || typeof message !== "string" || typeof page !== "string" || typeof userAgent !== "string") return echec();
  const { error } = await (await kollex()).rpc("submit_feedback", {
    p_kind: kind,
    p_message: message,
    p_page: page.slice(0, 500) || null,
    p_user_agent: userAgent.slice(0, 500) || null,
  });
  return versResultat(error);
}
