import { createElement } from "react";
import { badgeIconFor } from "@/lib/kollex/badge-icons";
import { cn } from "@/lib/utils";

// Icône d'un badge dans un médaillon : l'émoji de la base est traduit en icône au trait
// (src/lib/badge-icons.ts). `locked` : badge pas encore obtenu (grisé).
export function BadgeIcon({
  icon,
  size = "md",
  locked = false,
  className,
}: {
  icon: string | null | undefined;
  size?: "sm" | "md" | "lg";
  locked?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-kl-pill",
        size === "sm" && "size-9 [&_svg]:size-[18px]",
        size === "md" && "size-12 [&_svg]:size-6",
        size === "lg" && "size-24 [&_svg]:size-12",
        locked ? "bg-kl-surface-2 text-kl-muted" : "bg-chip-legendary-bg text-kx-or-texte",
        className,
      )}
    >
      {/* Icône choisie dans une table fixe (pas un composant créé au rendu). */}
      {createElement(badgeIconFor(icon))}
    </span>
  );
}
