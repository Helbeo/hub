// Kollex (K5b) : journal du jeu, chaque entrée « kollex_* » de platform.audit_log en français
// lisible (repris de Kollex). Seules les actions du jeu sont montrées (préfixe kollex_).
// Fonction pure (testée) : les noms (joueurs, cartes, badges, lots) sont fournis
// par la page, qui les lit avec les droits de l'admin.

export type AuditNames = {
  user: (id: unknown) => string;
  card: (id: unknown) => string;
  badge: (id: unknown) => string;
  ticket: (id: unknown) => string;
  date: (iso: unknown) => string;
};

/** Types d'action proposés dans le filtre (dans cet ordre). */
export const AUDIT_ACTIONS: Record<string, string> = {
  kollex_launch_game: "Lancement du jeu",
  kollex_update_settings: "Réglages",
  kollex_set_card_exclusion: "Catalogue",
  kollex_grant_pack: "Paquets bonus",
  kollex_give_card: "Cartes offertes",
  kollex_create_gold_ticket: "Ticket d'or : création",
  kollex_extend_gold_ticket: "Ticket d'or : prolongation",
  kollex_mark_gold_delivered: "Ticket d'or : lot remis",
  kollex_create_org_badge: "Badges : création",
  kollex_set_badge_active: "Badges : activation",
  kollex_award_badge: "Badges : attribution",
};

const n = (x: unknown) => Number(x ?? 0);
const s = (x: unknown) => (typeof x === "string" ? x : "");
const plural = (k: number, one: string, many: string) => (k > 1 ? many : one);

/** Titre (type d'action) et phrase de détail. */
export function describeAudit(action: string, details: Record<string, unknown>, names: AuditNames): { title: string; text: string } {
  const d = details ?? {};
  const title = AUDIT_ACTIONS[action] ?? action;
  switch (action) {
    case "kollex_launch_game":
      return { title, text: "Le jeu a été lancé pour tous les membres." };
    case "kollex_update_settings": {
      if (typeof d.trades_enabled === "boolean") {
        const cancelled = n(d.cancelled_trades);
        return {
          title,
          text: d.trades_enabled
            ? "Échanges activés."
            : `Échanges désactivés${cancelled ? ` : ${cancelled} ${plural(cancelled, "offre en attente annulée", "offres en attente annulées")}` : ""}.`,
        };
      }
      return { title, text: "Réglages modifiés." };
    }
    case "kollex_set_card_exclusion":
      return { title, text: `Carte « ${names.card(d.card_id)} » ${d.excluded ? "exclue du jeu" : "réintégrée dans le jeu"}.` };
    case "kollex_grant_pack": {
      const count = n(d.count);
      const limit = d.expires_at ? `, à ouvrir avant le ${names.date(d.expires_at)}` : "";
      return d.user_id
        ? { title, text: `Paquet bonus offert à ${names.user(d.user_id)}${limit}.` }
        : { title, text: `Paquet bonus offert à tout le CSE (${count} ${plural(count, "joueur", "joueurs")})${limit}.` };
    }
    case "kollex_give_card":
      return { title, text: `Carte « ${names.card(d.card_id)} » offerte à ${names.user(d.user_id)}.` };
    case "kollex_create_gold_ticket":
      return { title, text: `Lot « ${s(d.name)} » créé : ${n(d.stock)} ${plural(n(d.stock), "lot", "lots")}${d.ends_at ? `, jusqu'au ${names.date(d.ends_at)}` : ""}.` };
    case "kollex_extend_gold_ticket":
      return { title, text: `Lot « ${names.ticket(d.ticket_id)} » prolongé jusqu'au ${names.date(d.new_end)}.` };
    case "kollex_mark_gold_delivered":
      return { title, text: `Lot remis à ${names.user(d.user_id)}.` };
    case "kollex_create_org_badge": {
      const kind = d.kind === "auto" ? "automatique" : "manuel";
      const awarded = n(d.awarded);
      return {
        title,
        text: `Badge « ${s(d.name)} » créé (${kind}${d.is_secret ? ", secret" : ""})${awarded ? `, attribué tout de suite à ${awarded} ${plural(awarded, "joueur", "joueurs")}` : ""}.`,
      };
    }
    case "kollex_set_badge_active":
      return { title, text: `Badge « ${s(d.name)} » ${d.active ? "réactivé" : "désactivé"}.` };
    case "kollex_award_badge":
      return { title, text: `Badge « ${names.badge(d.badge_id)} » attribué à ${names.user(d.user_id)}.` };
    default:
      return { title, text: "" };
  }
}
