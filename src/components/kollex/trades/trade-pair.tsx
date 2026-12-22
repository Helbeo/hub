// Les deux cartes d'un échange côte à côte : « Tu donnes » / « Tu reçois ».
import { ArrowLeftRight } from "lucide-react";
import { GameCard } from "@/components/kollex/game/game-card";
import type { Rarity } from "@/lib/kollex/cards";
import type { TradeCard } from "@/lib/kollex/trades";
import { T } from "@/lib/kollex/textes";

function Side({ label, card, rarity }: { label: string; card: TradeCard | null; rarity?: Rarity }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center">
      <span className="text-[12px] font-semibold tracking-[0.14em] text-kl-muted uppercase">{label}</span>
      <div className="w-24">
        {card ? (
          <GameCard card={{ number: card.number, name: card.name, image_path: card.image_path, rarity_id: card.rarity_id }} rarity={rarity} />
        ) : (
          <GameCard variant="back" card={{ number: "", name: "", image_path: null, rarity_id: 1 }} />
        )}
      </div>
      <span className="w-full truncate text-sm font-semibold">{card ? card.name : T.echanges.carteSupprimee}</span>
    </div>
  );
}

export function TradePair({ give, get, rarities }: { give: TradeCard | null; get: TradeCard | null; rarities: Map<number, Rarity> }) {
  return (
    <div className="flex items-center gap-2">
      <Side label={T.echanges.vousDonnez} card={give} rarity={give ? rarities.get(give.rarity_id) : undefined} />
      <ArrowLeftRight className="size-5 shrink-0 text-kl-muted" aria-hidden />
      <Side label={T.echanges.vousRecevez} card={get} rarity={get ? rarities.get(get.rarity_id) : undefined} />
    </div>
  );
}
