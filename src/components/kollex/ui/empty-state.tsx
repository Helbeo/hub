// État vide (DESIGN.md §11.5) : petite pile de dos de carte + phrase complice + action éventuelle.
import type { ReactNode } from "react";
import { CardStackVisual } from "@/components/kollex/game/home/card-stack-visual";
import { cn } from "@/lib/utils";

export function EmptyState({ text, hint, children, className, ...props }: { text: string; hint?: string; children?: ReactNode; className?: string } & Omit<React.ComponentProps<"div">, "children">) {
  return (
    <div className={cn("kl-rise kl-panel-edge flex flex-col items-center gap-3 rounded-kl-panel bg-kl-surface px-6 py-8 text-center", className)} {...props}>
      <CardStackVisual className="mb-2 w-14" />
      <p className="max-w-xs text-[15px] text-kl-text-2">{text}</p>
      {hint ? <p className="max-w-xs text-[13px] text-kl-muted">{hint}</p> : null}
      {children}
    </div>
  );
}
