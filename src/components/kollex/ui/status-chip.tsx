import { cn } from "@/lib/utils";

// Pastille d'état (docs/DESIGN.md §6) : « Nouveau », « ×3 », « Verrouillée ».
// Pilule surface 2, texte secondaire ; « Nouveau » peut prendre l'or (tone="accent").
export function StatusChip({
  children,
  tone = "neutral",
  className,
  ...props
}: React.ComponentProps<"span"> & { tone?: "neutral" | "accent" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-kl-pill px-2.5 py-1 text-[13px] leading-none font-semibold tabular",
        tone === "accent" ? "bg-kx-or text-kx-sur-or" : "bg-kl-surface-2 text-kl-text-2",
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
