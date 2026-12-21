// Petite pile de dos de carte : visuel des raccourcis et des états vides (DESIGN.md §11.5).
import { CardBack } from "@/components/kollex/brand/card-back";
import { cn } from "@/lib/utils";

export function CardStackVisual({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("relative shrink-0 [aspect-ratio:1030/1527]", className)}>
      {[-10, 6, 0].map((r, i) => (
        <div
          key={i}
          className={cn("absolute inset-0 overflow-hidden rounded-kl-card-sm shadow-kl-card", i < 2 && "opacity-60")}
          style={{ transform: `rotate(${r}deg) translateX(${r * 0.6}%)` }}
        >
          <CardBack />
        </div>
      ))}
    </div>
  );
}
