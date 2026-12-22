// /kollex/echanges (K4c) : offres reçues, envoyées et historique, repris de Kollex (get_trades).
import { Suspense } from "react";
import { cacheLife } from "next/cache";
import { TradesBoard } from "@/components/kollex/trades/trades-board";
import { ScreenTitle } from "@/components/kollex/ui/typography";
import { Squelette } from "@/components/squelette";
import { EcranFrais } from "@/components/kollex/ecran-frais";
import { VIE_ECRAN } from "@/lib/kollex/fraicheur";
import { getRarities, getToday } from "@/lib/kollex/game-data";
import { getTrades } from "@/lib/kollex/trades";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";

async function TradesContent({ envoyee }: { envoyee: boolean }) {
  "use cache: private";
  cacheLife(VIE_ECRAN);
  const renduA = new Date().toISOString();
  await exigerModule("kollex");
  const [trades, rarities, today] = await Promise.all([getTrades(), getRarities(), getToday()]);
  const flash = envoyee ? T.echanges.envoyee : undefined;
  return (
    <EcranFrais renduA={renduA} attente={<Squelette forme="liste" />}>
      <section className="mx-auto flex w-full max-w-md flex-col gap-4 lg:max-w-2xl">
        <ScreenTitle>{T.echanges.titre}</ScreenTitle>
        {"error" in trades ? (
          <p role="alert" className="text-sm font-medium text-kl-danger">{trades.error}</p>
        ) : (
          <TradesBoard trades={trades} rarities={rarities} serverNow={today.server_now} flash={flash} />
        )}
      </section>
    </EcranFrais>
  );
}

async function Echanges({ searchParams }: PageProps<"/kollex/echanges">) {
  return <TradesContent envoyee={(await searchParams).envoyee === "1"} />;
}

export default function PageEchanges(props: PageProps<"/kollex/echanges">) {
  return (
    <Suspense fallback={<Squelette forme="liste" />}>
      <Echanges {...props} />
    </Suspense>
  );
}
