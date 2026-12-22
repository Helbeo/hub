// Avatar V1 : initiales sur un médaillon teinté (teinte sourde tirée de l'identifiant : docs/DESIGN.md §11.4).
import { cn } from "@/lib/utils";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

const TINTS = [
  "bg-kl-avatar-1-bg text-kl-avatar-1-fg",
  "bg-kl-avatar-2-bg text-kl-avatar-2-fg",
  "bg-kl-avatar-3-bg text-kl-avatar-3-fg",
  "bg-kl-avatar-4-bg text-kl-avatar-4-fg",
  "bg-kl-avatar-5-bg text-kl-avatar-5-fg",
  "bg-kl-avatar-6-bg text-kl-avatar-6-fg",
] as const;

/** Teinte stable pour une personne (même identifiant = même teinte, partout). */
export function avatarTint(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return TINTS[Math.abs(h) % TINTS.length];
}

export function Avatar({
  name,
  seed,
  size = "md",
  className,
}: {
  name: string;
  /** Identifiant qui fixe la teinte (sinon le nom). */
  seed?: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-kl-pill font-semibold",
        avatarTint(seed ?? name),
        size === "sm" && "size-8 text-[13px]",
        size === "md" && "size-11 text-sm",
        size === "lg" && "size-16 font-display text-xl font-bold",
        size === "xl" && "size-20 font-display text-2xl font-bold",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
