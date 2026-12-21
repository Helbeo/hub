// Icônes des badges : la base stocke un émoji (colonne badges.icon), l'interface affiche
// une icône au trait (Lucide), conformément à docs/DESIGN.md (aucun émoji dans l'interface).
// Seule table de correspondance de l'application. Le formulaire admin enregistre toujours
// l'émoji (clé ci-dessous) : la base ne change pas.
// Émoji inconnu ou absent → icône « badge » générique (Award).
import {
  Award,
  BookOpen,
  Brain,
  Clover,
  Coffee,
  Crown,
  Flame,
  Gamepad2,
  Gem,
  Gift,
  Handshake,
  Heart,
  Hexagon,
  Lightbulb,
  Medal,
  Moon,
  Palette,
  PartyPopper,
  Pizza,
  Rainbow,
  Rocket,
  Sparkles,
  Star,
  Sunrise,
  Target,
  TreePalm,
  Trophy,
  VenetianMask,
  WandSparkles,
  Zap,
  type LucideIcon,
} from "lucide-react";

/** Émoji (sans sélecteur de variante U+FE0F) → icône au trait. */
export const BADGE_ICON_MAP: Record<string, LucideIcon> = {
  "🏅": Medal,
  "🏆": Trophy,
  "⭐": Star,
  "🌟": Sparkles,
  "🔥": Flame,
  "💎": Gem,
  "🎯": Target,
  "🚀": Rocket,
  "🎉": PartyPopper,
  "🎁": Gift,
  "☕": Coffee,
  "🍕": Pizza,
  "🎮": Gamepad2,
  "📚": BookOpen,
  "🧠": Brain,
  "💡": Lightbulb,
  "🤝": Handshake,
  "❤": Heart,
  "🌈": Rainbow,
  "🦄": WandSparkles,
  "🍀": Clover,
  "⚡": Zap,
  "👑": Crown,
  "🕵": VenetianMask,
  "🎨": Palette,
  "🏖": TreePalm,
  "🐝": Hexagon,
  "🌙": Moon,
  "🌅": Sunrise,
};

export const DEFAULT_BADGE_ICON: LucideIcon = Award;

function normalize(emoji: string): string {
  return emoji.replace(/️/g, "").trim();
}

/** Icône au trait pour l'émoji stocké en base (icône générique si inconnu ou vide). */
export function badgeIconFor(emoji: string | null | undefined): LucideIcon {
  if (!emoji) return DEFAULT_BADGE_ICON;
  return BADGE_ICON_MAP[normalize(emoji)] ?? DEFAULT_BADGE_ICON;
}

/** Nom de l'icône pour les lecteurs d'écran (textes centralisés dans src/lib/textes.ts). */
export function badgeIconLabel(emoji: string | null | undefined, labels: Record<string, string>): string {
  const key = emoji ? normalize(emoji) : "";
  return (key && labels[key]) || labels.inconnue;
}

/** Vrai si l'émoji a une icône dédiée (sinon l'icône générique est utilisée). */
export function hasBadgeIcon(emoji: string | null | undefined): boolean {
  return !!emoji && normalize(emoji) in BADGE_ICON_MAP;
}
