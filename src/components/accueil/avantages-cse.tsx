import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CarteAvantage, IconeAvantages } from "@/components/avantages/carte-avantage";
import type { Avantage } from "@/lib/avantages-regles";

/**
 * Section « Mes avantages » de l'accueil (migration 26), à part des jeux (« Vos
 * applications ») : seulement si la brique est activée pour le CSE. Les derniers avantages
 * valables, et le lien vers la page complète /avantages. Sans avantage : une phrase, et
 * pour un admin le lien pour publier le premier.
 * Identité de la brique (icône turquoise) dans le cadre neutre du HUB (cartes blanches).
 */
export function AvantagesCse({
  derniers,
  total,
  titre,
  admin,
}: {
  derniers: Avantage[];
  total: number;
  titre: string;
  admin: boolean;
}) {
  return (
    <section aria-labelledby="titre-avantages" className="flex flex-col gap-4" data-testid="section-avantages">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <IconeAvantages className="size-9 rounded-xl [&_svg]:size-[18px]" />
          <h2 id="titre-avantages" className="font-display text-[22px] leading-[1.2] font-bold text-hub-text">{titre}</h2>
          {total > 0 ? (
            <span className="rounded-kl-pill bg-hub-surface-2 px-2.5 py-0.5 text-xs font-medium text-hub-text-2">{total}</span>
          ) : null}
        </div>
        {total > 0 ? (
          <Link
            href="/avantages"
            className="flex items-center gap-1.5 rounded-kl-control text-sm font-medium text-hub-mint-text underline-offset-4 outline-none hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus"
            data-testid="voir-avantages"
          >
            {total > derniers.length ? `Voir les ${total} avantages` : "Voir tous les avantages"}
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        ) : null}
      </div>
      {derniers.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {derniers.map((a) => (
            <CarteAvantage key={a.id} avantage={a} resume />
          ))}
        </ul>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-hub-card border border-dashed border-hub-line-strong bg-hub-surface p-5 text-sm text-hub-text-2">
          <span>Aucun avantage publié pour le moment. Les réductions et bons plans apparaîtront ici.</span>
          {admin ? (
            <Link href="/admin/avantages/nouveau" className="font-medium text-hub-mint-text underline-offset-4 hover:underline">
              Publier un avantage
            </Link>
          ) : null}
        </div>
      )}
    </section>
  );
}
