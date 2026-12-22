// /kollex/echanges (K4c) : offres reçues, envoyées et historique, repris de Kollex (get_trades).
import { Suspense } from "react";
import { TradesBoard } from "@/components/kollex/trades/trades-board";
import { ScreenTitle } from "@/components/kollex/ui/typography";
import { Squelette } from "@/components/squelette";
import { getRarities, getToday } from "@/lib/kollex/game-data";
import { getTrades } from "@/lib/kollex/trades";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";

async function TradesContent({ searchParams }: PageProps<"/kollex/echanges">) {
  await exigerModule("kollex");
  const [trades, rarities, today, sp] = await Promise.all([getTrades(), getRarities(), getToday(), searchParams]);
  const flash = sp.envoyee === "1" ? T.echanges.envoyee : undefined;
  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-4 lg:max-w-2xl">
      <ScreenTitle>{T.echanges.titre}</ScreenTitle>
      {"error" in trades ? (
        <p role="alert" className="text-sm font-medium text-kl-danger">{trades.error}</p>
      ) : (
        <TradesBoard trades={trades} rarities={rarities} serverNow={today.server_now} flash={flash} />
      )}
    </section>
  );
}

export default function PageEchanges(props: PageProps<"/kollex/echanges">) {
  return (
    <Suspense fallback={<Squelette forme="liste" />}>
      <TradesContent {...props} />
    </Suspense>
  );
}
