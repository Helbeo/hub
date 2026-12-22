// /kollex/pioche (K4c) : pioche miracle, reprise de Kollex. Déjà faite (carte du jour + compte
// à rebours), aucun paquet disponible (réessayer plus tard), ou choix d'un paquet de collègue.
import { Suspense } from "react";
import { Countdown } from "@/components/kollex/game/countdown";
import { GameCard } from "@/components/kollex/game/game-card";
import { MiracleBoard } from "@/components/kollex/game/miracle-board";
import { RetryButton } from "@/components/kollex/retry-button";
import { EmptyState } from "@/components/kollex/ui/empty-state";
import { RarityChip } from "@/components/kollex/ui/rarity-chip";
import { ScreenTitle } from "@/components/kollex/ui/typography";
import { Squelette } from "@/components/squelette";
import { getMiracleOffer, getRarities, getSettings, getToday } from "@/lib/kollex/game-data";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";

async function MiracleContent() {
  await exigerModule("kollex");
  const [today, rarities] = await Promise.all([getToday(), getRarities()]);
  if (!today.launched) return null;
  const byId = new Map(rarities.map((r) => [r.id, r]));
  const header = <ScreenTitle>{T.pioche.titre}</ScreenTitle>;

  if (today.miracle.done && today.miracle.card) {
    const card = today.miracle.card;
    return (
      <div className="mx-auto flex w-full max-w-sm flex-col items-center gap-4 text-center" data-testid="miracle-done">
        {header}
        <p className="text-kl-text-2">{T.pioche.dejaFaite}</p>
        <div className="w-[50%] max-w-[220px]">
          <GameCard card={card} rarity={byId.get(card.rarity_id)} size="lg" preload />
        </div>
        <div className="flex flex-col items-center gap-1">
          <p className="font-display text-[22px] font-bold">{card.name}</p>
          <RarityChip rarity={byId.get(card.rarity_id)} />
          <p className="text-[13px] text-kl-muted">{T.pioche.carteDuJour(card.from_name)}</p>
        </div>
        <p className="font-display text-xl font-bold text-kl-text tabular" data-testid="next-miracle">
          <Countdown target={today.next_reset_at} serverNow={today.server_now} text="prochainePioche" />
        </p>
      </div>
    );
  }

  const [res, settings] = await Promise.all([getMiracleOffer(), getSettings()]);
  if ("error" in res) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">
        {header}
        <p role="alert" className="text-sm font-medium text-kl-danger">{res.error}</p>
      </div>
    );
  }
  if (res.offer.packs.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-sm flex-col items-center gap-4 py-6 text-center" data-testid="miracle-empty">
        {header}
        <EmptyState text={T.pioche.vide} className="w-full">
          <RetryButton label={T.pioche.reessayer} />
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      {header}
      <MiracleBoard offer={res.offer} rarities={rarities} bonusPoints={settings.miracle_bonus_points ?? 1} />
    </div>
  );
}

export default function PagePioche() {
  return (
    <Suspense fallback={<Squelette forme="kollex" />}>
      <MiracleContent />
    </Suspense>
  );
}
