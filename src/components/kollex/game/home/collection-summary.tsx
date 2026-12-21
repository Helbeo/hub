// Accueil : où en est ma collection (DESIGN.md §11.1) — panneau vedette de l'écran.
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { GameCard } from "@/components/kollex/game/game-card";
import { Panel } from "@/components/kollex/ui/card";
import { RarityBreakdown } from "@/components/kollex/ui/progress-bar";
import { RarityChip } from "@/components/kollex/ui/rarity-chip";
import { BigNumber, Caption, Overline } from "@/components/kollex/ui/typography";
import type { Rarity } from "@/lib/kollex/cards";
import type { Collection } from "@/lib/kollex/game-data";
import { T } from "@/lib/kollex/textes";

export function CollectionSummary({ collection, rarities }: { collection: Collection; rarities: Rarity[] }) {
  const byId = new Map(rarities.map((r) => [r.id, r]));
  const pct = collection.total_count > 0 ? Math.round((collection.owned_count / collection.total_count) * 100) : 0;
  // Dernière trouvaille : la carte possédée obtenue le plus récemment.
  const latest = collection.cards
    .filter((c) => c.copies > 0 && c.first_obtained_at)
    .sort((a, b) => (b.first_obtained_at ?? "").localeCompare(a.first_obtained_at ?? ""))[0];
  const missing = collection.total_count - collection.owned_count;

  return (
    <Panel className="kl-panel-feature px-(--card-spacing)" data-testid="collection-summary">
      <Link href="/kollex/collection" className="flex items-start gap-4 rounded-kl-control">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <Overline as="h2">{T.accueil.collectionTitre}</Overline>
          <div className="flex items-baseline gap-2">
            <BigNumber>{collection.owned_count}</BigNumber>
            <span className="font-display text-xl font-bold text-kl-muted tabular">/ {collection.total_count}</span>
            <span className="ml-auto text-sm font-semibold text-kx-or-texte tabular">{pct} %</span>
          </div>
          <RarityBreakdown
            parts={collection.by_rarity.flatMap((r) => {
              const info = byId.get(r.rarity_id);
              return info ? [{ rarity: info, count: r.owned }] : [];
            })}
            total={collection.total_count}
            label={T.collection.parRarete}
          />
          <Caption>{missing > 0 ? T.accueil.collectionReste(missing) : T.accueil.collectionComplete}</Caption>
        </div>
        {latest?.name ? (
          <div className="flex w-[30%] max-w-28 shrink-0 flex-col items-center gap-1.5">
            <GameCard card={{ number: latest.number, name: latest.name, image_path: latest.image_path ?? null, rarity_id: latest.rarity_id }} rarity={byId.get(latest.rarity_id)} />
            <span className="text-center text-[12px] font-medium leading-tight text-kl-muted">{T.accueil.derniereTrouvaille}</span>
          </div>
        ) : (
          <ChevronRight className="size-5 shrink-0 self-center text-kl-muted" aria-hidden />
        )}
      </Link>
      {latest?.name ? (
        <div className="flex items-center gap-2 border-t border-kl-line pt-3 text-sm">
          <span className="min-w-0 flex-1 truncate text-kl-text-2">{latest.name}</span>
          <RarityChip rarity={byId.get(latest.rarity_id)} />
        </div>
      ) : null}
    </Panel>
  );
}
