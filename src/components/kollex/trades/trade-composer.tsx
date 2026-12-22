"use client";

// Proposer un échange : je choisis une de mes cartes de même rareté (non
// verrouillée), je vois le récapitulatif, j'envoie. La base revérifie tout.
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createTradeAction } from "@/app/(modules)/kollex/actions";
import { signalerModification } from "@/components/kollex/ecran-frais";
import { GameCard } from "@/components/kollex/game/game-card";
import { TradePair } from "@/components/kollex/trades/trade-pair";
import { Button } from "@/components/ui/button";
import type { Rarity } from "@/lib/kollex/cards";
import type { TradeOptions } from "@/lib/kollex/trades";
import { Overline } from "@/components/kollex/ui/typography";
import { T } from "@/lib/kollex/textes";

export function TradeComposer({ options, rarities }: { options: TradeOptions; rarities: Rarity[] }) {
  const router = useRouter();
  const byId = useMemo(() => new Map(rarities.map((r) => [r.id, r])), [rarities]);
  const rarity = byId.get(options.requested.rarity_id);
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mine = options.my_cards.find((c) => c.instance_id === chosen) ?? null;

  async function send() {
    if (!mine || !options.requested.instance_id) return;
    setBusy(true);
    setError(null);
    const res = await createTradeAction(mine.instance_id, options.requested.instance_id);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    signalerModification();
    router.push("/kollex/echanges?envoyee=1");
  }

  if (mine) {
    return (
      <div className="flex flex-col gap-4" data-testid="trade-recap">
        <Overline as="h2">{T.echanges.recap}</Overline>
        <div className="rounded-kl-panel bg-kl-surface p-4">
          <TradePair
            give={mine}
            get={{ ...options.requested, instance_id: options.requested.instance_id ?? "" }}
            rarities={byId}
          />
        </div>
        <p className="text-[13px] text-kl-muted">{T.echanges.regles}</p>
        {error ? <p role="alert" className="text-sm font-medium text-kl-danger" data-testid="trade-error">{error}</p> : null}
        <Button size="lg" disabled={busy} onClick={() => void send()} data-testid="trade-send">
          {T.echanges.envoyer}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => setChosen(null)}>{T.echanges.changer}</Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <Overline as="h2">{T.echanges.choisir}</Overline>
      {options.my_cards.length === 0 ? (
        <p className="rounded-kl-panel bg-kl-surface p-6 text-center text-kl-text-2" data-testid="no-trade-cards">
          {T.echanges.aucuneCarte(rarity?.name ?? "")}
        </p>
      ) : (
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {options.my_cards.map((c) => (
            <li key={c.card_id}>
              <button
                type="button"
                onClick={() => setChosen(c.instance_id)}
                className="flex w-full flex-col gap-1.5 rounded-kl-card-sm text-left"
                data-testid="my-trade-card"
                aria-label={`${c.name} (${c.number})`}
              >
                <GameCard card={{ number: c.number, name: c.name, image_path: c.image_path, rarity_id: c.rarity_id }} rarity={byId.get(c.rarity_id)} />
                <span className="text-[13px] text-kl-muted tabular">{T.echanges.exemplairesLibres(c.copies_free)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
