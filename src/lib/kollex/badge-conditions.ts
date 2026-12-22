// Conditions des badges automatiques (celles gérées par evaluate_badges) :
// libellés pour l'écran admin. La base valide et évalue ; ici, on ne fait qu'afficher.
import type { Rarity } from "@/lib/kollex/cards";

export const CONDITION_TYPES = [
  "distinct_cards",
  "collection_percent",
  "rarity_count",
  "category_count",
  "owns_card",
  "trades_count",
  "login_streak",
] as const;
export type ConditionType = (typeof CONDITION_TYPES)[number];

export type BadgeCondition = { type: string; value: unknown } | null;

/** Icônes proposées pour les badges du CSE. */
export const BADGE_ICONS = ["🏅", "🏆", "⭐", "🌟", "🔥", "💎", "🎯", "🚀", "🎉", "🎁", "☕", "🍕", "🎮", "📚", "🧠", "💡", "🤝", "❤️", "🌈", "🦄", "🍀", "⚡", "👑", "🕵️", "🎨", "🏖️", "🐝", "🌙"];

/** Phrase lisible pour une condition (ou null si inconnue). */
export function describeCondition(c: BadgeCondition, ctx: { rarities: Rarity[]; cards: { id: string; name: string }[] }): string | null {
  if (!c) return null;
  const v = c.value as Record<string, unknown> | number | string;
  const n = (x: unknown) => Number(x);
  switch (c.type) {
    case "distinct_cards":
      return `Posséder ${n(v)} carte${n(v) > 1 ? "s" : ""} différente${n(v) > 1 ? "s" : ""}`;
    case "collection_percent":
      return `Compléter ${n(v)} % de la collection`;
    case "rarity_count": {
      const o = v as Record<string, unknown>;
      const r = ctx.rarities.find((x) => x.code === o.rarity);
      return `Posséder ${n(o.count)} carte${n(o.count) > 1 ? "s" : ""} « ${r?.name ?? String(o.rarity)} » différente${n(o.count) > 1 ? "s" : ""}`;
    }
    case "category_count": {
      const o = v as Record<string, unknown>;
      return `Posséder ${n(o.count)} carte${n(o.count) > 1 ? "s" : ""} « ${String(o.category)} » différente${n(o.count) > 1 ? "s" : ""}`;
    }
    case "owns_card":
      return `Posséder la carte « ${ctx.cards.find((x) => x.id === v)?.name ?? "?"} »`;
    case "trades_count":
      return `Réaliser ${n(v)} échange${n(v) > 1 ? "s" : ""}`;
    case "login_streak":
      return `Se connecter ${n(v)} jours d'affilée`;
    case "packs_opened":
      return `Ouvrir ${n(v)} paquet${n(v) > 1 ? "s" : ""}`;
    case "opened_weekend":
      return "Ouvrir un paquet le week-end";
    case "opened_night":
      return "Ouvrir un paquet la nuit";
    default:
      return null;
  }
}
