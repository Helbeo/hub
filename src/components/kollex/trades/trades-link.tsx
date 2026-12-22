// Icône « Échanges » du bandeau, avec le nombre d'offres reçues en attente.
// Affichée seulement si les échanges sont activés dans le CSE, sur téléphone et
// tablette ; sur ordinateur, « Échanges » est un onglet du menu du haut.
import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";
import { T } from "@/lib/kollex/textes";

export function TradesLink({ count }: { count: number }) {
  return (
    <Link
      href="/kollex/echanges"
      aria-label={T.echanges.lienBandeau(count)}
      className="relative flex size-11 lg:hidden items-center justify-center rounded-kl-pill text-kl-text-2 hover:bg-kl-surface-2 hover:text-kl-text"
      data-testid="trades-link"
    >
      <ArrowLeftRight className="size-5" aria-hidden />
      {count > 0 ? (
        <span className="absolute right-0.5 top-0.5 flex h-5 min-w-5 items-center justify-center rounded-kl-pill bg-kx-or px-1 text-[12px] font-semibold text-kx-sur-or tabular" data-testid="trades-count">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}
