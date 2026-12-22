// Paquet scellé : dessin de la marque (src/lib/brand.ts), affiché en ligne.
// DA (docs/DESIGN.md §7) : lueur or diffuse derrière ; god pack : halo plus intense (son dessin
// porte déjà le liseré renforcé et le reflet holo). Réglages dans src/lib/card-fx.ts (PACK_FX).
// Purement décoratif : le contenu du paquet n'est tiré qu'à l'ouverture.
import { PackVisual } from "@/components/kollex/brand/pack-visual";
import { PACK_FX, packHalo } from "@/lib/kollex/card-fx";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

export function SealedPack({ gold = false, className }: { gold?: boolean; className?: string }) {
  return (
    <div
      role="img"
      aria-label={gold ? T.marque.godPack : T.marque.paquet}
      className={cn("relative aspect-[3/5] w-full select-none", className)}
      data-gold={gold || undefined}
    >
      {/* Halo or diffus derrière le paquet */}
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-x-[60%] -inset-y-[25%] transition-opacity duration-500"
        style={{ background: packHalo(gold ? PACK_FX.godHalo : PACK_FX.halo) }}
      />
      <PackVisual god={gold} className="relative drop-shadow-[0_18px_22px_color-mix(in_srgb,var(--kl-bg)_70%,transparent)]" />
    </div>
  );
}
