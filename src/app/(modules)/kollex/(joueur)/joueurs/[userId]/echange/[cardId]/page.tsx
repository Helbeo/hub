// /kollex/joueurs/[userId]/echange/[cardId] (K4c) : proposer un échange sur une carte d'un
// collègue, repris de Kollex. La base dit ce qui est possible (get_trade_options) et pourquoi.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Countdown } from "@/components/kollex/game/countdown";
import { GameCard } from "@/components/kollex/game/game-card";
import { TradeComposer } from "@/components/kollex/trades/trade-composer";
import { RarityChip } from "@/components/kollex/ui/rarity-chip";
import { ScreenTitle } from "@/components/kollex/ui/typography";
import { buttonVariants } from "@/components/ui/button";
import { Squelette } from "@/components/squelette";
import { getRarities, getToday } from "@/lib/kollex/game-data";
import { getTradeOptions } from "@/lib/kollex/trades";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";
import { cn } from "@/lib/utils";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function ComposerContent({ params }: PageProps<"/kollex/joueurs/[userId]/echange/[cardId]">) {
  await exigerModule("kollex");
  const { userId, cardId } = await params;
  if (!UUID.test(userId) || !UUID.test(cardId)) notFound();
  const [options, rarities, today] = await Promise.all([getTradeOptions(userId, cardId), getRarities(), getToday()]);
  const back = (
    <Link href={`/kollex/joueurs/${userId}`} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-3 w-fit")}>
      <ChevronLeft aria-hidden />
      {T.echanges.retourCollection}
    </Link>
  );
  if ("error" in options) {
    return (
      <section className="mx-auto flex w-full max-w-md flex-col gap-4">
        {back}
        <p role="alert" className="text-sm font-medium text-kl-danger">{options.error}</p>
      </section>
    );
  }
  const rarity = rarities.find((r) => r.id === options.requested.rarity_id);
  const req = options.requested;
  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-4" data-testid="trade-composer">
      {back}
      <ScreenTitle>{T.echanges.composerTitre}</ScreenTitle>
      <div className="flex items-center gap-4 rounded-kl-panel bg-kl-surface p-4">
        <div className="w-24 shrink-0">
          <GameCard card={{ number: req.number, name: req.name, image_path: req.image_path, rarity_id: req.rarity_id }} rarity={rarity} />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-[13px] text-kl-muted">{T.echanges.vousDemandez(options.owner.display_name)}</p>
          <p className="font-display text-lg font-bold">{req.name}</p>
          <RarityChip rarity={rarity} />
        </div>
      </div>
      {options.blocked ? (
        <div className="flex flex-col gap-1 rounded-kl-panel bg-kl-surface p-4" data-testid="trade-blocked" data-code={options.blocked.code}>
          <p className="text-kl-text">{options.blocked.message}</p>
          {options.next_offer_at ? (
            <p className="text-sm text-kl-muted tabular">
              <Countdown target={options.next_offer_at} serverNow={today.server_now} text="prochaineOffre" />
            </p>
          ) : null}
        </div>
      ) : (
        <TradeComposer options={options} rarities={rarities} />
      )}
    </section>
  );
}

export default function PageProposerEchange(props: PageProps<"/kollex/joueurs/[userId]/echange/[cardId]">) {
  return (
    <Suspense fallback={<Squelette forme="liste" />}>
      <ComposerContent {...props} />
    </Suspense>
  );
}
