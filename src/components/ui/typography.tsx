import { cn } from "@/lib/utils";

// Échelle typographique (docs/DESIGN.md §4).

/** Titre d'écran : Bricolage 800, 30 → 40 px. */
export function ScreenTitle({ className, ...props }: React.ComponentProps<"h1">) {
  return <h1 className={cn("font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] text-kl-text sm:text-[40px]", className)} {...props} />;
}

/** Titre de section : Bricolage 700, 22 → 26 px. */
export function SectionTitle({ className, ...props }: React.ComponentProps<"h2">) {
  return <h2 className={cn("font-display text-[22px] leading-[1.2] font-bold text-kl-text sm:text-[26px]", className)} {...props} />;
}

/** Sur-titre : 12–13 px, majuscules, espacement +0,14 em, couleur discrète. */
export function Overline({ className, as: Tag = "p", ...props }: React.ComponentProps<"p"> & { as?: "p" | "h2" | "h3" }) {
  return <Tag className={cn("text-[13px] leading-[1.4] font-semibold tracking-[0.14em] text-kl-muted uppercase", className)} {...props} />;
}

/** Gros chiffre : Bricolage 700, 32 → 40 px, chiffres tabulaires. */
export function BigNumber({ className, ...props }: React.ComponentProps<"span">) {
  return <span className={cn("font-display text-[32px] leading-none font-bold tabular text-kl-text sm:text-[40px]", className)} {...props} />;
}

/** Légende, date : 13 px, texte discret. */
export function Caption({ className, ...props }: React.ComponentProps<"p">) {
  return <p className={cn("text-[13px] leading-[1.4] font-medium text-kl-muted", className)} {...props} />;
}
