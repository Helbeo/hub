// /kollex (K4a) : accueil du jour, repris de Kollex. Paquet du jour (ou cartes du jour en
// éventail + compte à rebours), paquets bonus, quêtes, jetons, pioche miracle (get_today), et,
// pour donner vie à l'écran : ma collection, le podium du mois, les trouvailles des collègues.
// Tout vient des fonctions K2 du schéma kollex (CSE et module vérifiés par la base).
import { Suspense } from "react";
import { cacheLife } from "next/cache";
import Link from "next/link";
import { Check, ChevronRight, Circle, Gift } from "lucide-react";
import { Countdown } from "@/components/kollex/game/countdown";
import { SealedPack } from "@/components/kollex/game/sealed-pack";
import { TokenPanel } from "@/components/kollex/game/token-panel";
import { buttonVariants } from "@/components/ui/button";
import { Panel } from "@/components/kollex/ui/card";
import { Caption, Overline, ScreenTitle } from "@/components/kollex/ui/typography";
import { ActivityFeed } from "@/components/kollex/game/home/activity-feed";
import { CardStackVisual } from "@/components/kollex/game/home/card-stack-visual";
import { CollectionSummary } from "@/components/kollex/game/home/collection-summary";
import { MiniPodium } from "@/components/kollex/game/home/mini-podium";
import { TodayFan } from "@/components/kollex/game/home/today-fan";
import { getCollection, getCseActivity, getMonthlyLeaderboard, getPack, getRarities, getToday } from "@/lib/kollex/game-data";
import { formatDateParis, formatDayParis } from "@/lib/kollex/paris-time";
import { exigerModule } from "@/lib/modules";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";
import { Squelette } from "@/components/squelette";
import { EcranFrais } from "@/components/kollex/ecran-frais";
import { VIE_ECRAN } from "@/lib/kollex/fraicheur";

async function HomeContent() {
  "use cache: private";
  cacheLife(VIE_ECRAN);
  const renduA = new Date().toISOString();
  const session = await exigerModule("kollex");
  const today = await getToday();
  if (!today.launched) return null;
  const daily = today.daily_pack;
  const questsDone = today.quests.filter((q) => q.done).length;
  const [rarities, collection, board, activity, dailyPack] = await Promise.all([
    getRarities(),
    getCollection(),
    getMonthlyLeaderboard().catch(() => null),
    getCseActivity(),
    daily.opened && daily.pack_id ? getPack(daily.pack_id) : Promise.resolve(null),
  ]);
  const rise = (i: number) => ({ "--i": i }) as React.CSSProperties;

  return (
    <EcranFrais renduA={renduA} attente={<Squelette forme="kollex" />}>
      <div className="mx-auto flex w-full max-w-md flex-col gap-6 lg:grid lg:max-w-none lg:grid-cols-2 lg:items-start lg:gap-x-12 lg:gap-y-8">
        {/* Sur ordinateur : paquet du jour à gauche, le reste à droite, le tout centré en hauteur. */}
        <div className="flex flex-col gap-6">
          <header className="kl-rise flex flex-col gap-2" style={rise(0)}>
            <Caption className="text-[15px] text-kl-muted">
              <span data-testid="player-name">{T.accueil.bonjour(session.membership.display_name)}</span>
              <span aria-hidden> · </span>
              {formatDayParis(today.server_now)}
            </Caption>
            <ScreenTitle>{daily.opened ? T.accueil.titreOuvert : T.accueil.titrePret}</ScreenTitle>
          </header>

          {/* Paquet du jour */}
          <section className="kl-rise flex flex-col items-center gap-4 text-center" style={rise(1)} data-testid="daily-pack">
            {daily.opened ? (
              <>
                {dailyPack && "pack" in dailyPack ? (
                  <>
                    <Overline as="h2" className="self-start">{T.accueil.tesCartesDuJour}</Overline>
                    <TodayFan cards={dailyPack.pack.cards} rarities={rarities} href={`/kollex/paquet/${daily.pack_id}`} />
                  </>
                ) : null}
                <p className="font-display text-2xl font-bold text-kl-text" data-testid="next-pack">
                  <Countdown target={today.next_reset_at} serverNow={today.server_now} text="prochainPaquet" />
                </p>
                <Caption>{T.accueil.nonCumulable}</Caption>
                {daily.pack_id ? (
                  <Link href={`/kollex/paquet/${daily.pack_id}`} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full")}>
                    {T.accueil.revoirPaquet}
                  </Link>
                ) : null}
              </>
            ) : (
              <>
                <Link href="/kollex/paquet/ouvrir" className="w-40 py-2 lg:w-56" aria-hidden tabIndex={-1}>
                  <SealedPack />
                </Link>
                <Caption className="text-kl-text-2">{T.accueil.paquetPret}</Caption>
                <Link href="/kollex/paquet/ouvrir" data-testid="open-daily" className={cn(buttonVariants({ size: "lg" }), "w-full")}>
                  {T.accueil.ouvrirPaquet}
                </Link>
                <Caption>{T.accueil.nonCumulable}</Caption>
              </>
            )}
          </section>

          {"collection" in collection ? (
            <div className="kl-rise" style={rise(2)}>
              <CollectionSummary collection={collection.collection} rarities={rarities} />
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-6">
          {/* Paquets bonus */}
          {today.bonus_packs.length > 0 ? (
            <Panel className="kl-rise px-(--card-spacing)" style={rise(3)} data-testid="bonus-packs">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <Gift className="size-5 text-kx-or-texte" aria-hidden />
                {T.accueil.bonusTitre(today.bonus_packs.length)}
              </h2>
              <ul className="flex flex-col gap-2">
                {today.bonus_packs.map((b) => (
                  <li key={b.grant_id} className="flex items-center justify-between gap-3 rounded-kl-control bg-kl-surface-2 py-2 pr-2 pl-3">
                    <div className="flex min-w-0 flex-col">
                      <span className="text-[15px] text-kl-text">{T.accueil.bonusRaison[b.reason] ?? ""}</span>
                      <Caption>{b.expires_at ? T.accueil.bonusExpire(formatDateParis(b.expires_at)) : T.accueil.bonusSansLimite}</Caption>
                    </div>
                    <Link href={`/kollex/paquet/ouvrir?bonus=${b.grant_id}`} className={buttonVariants({ variant: "outline" })}>
                      {T.accueil.ouvrir}
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {/* Quêtes du jour (sans « échange » si les échanges sont désactivés : la base ne les renvoie pas) */}
          <Panel className="kl-rise px-(--card-spacing)" style={rise(4)} data-testid="quests">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">{T.accueil.quetesTitre}</h2>
              <span className="text-kl-text-2 tabular">{T.accueil.quetesCompte(questsDone, today.quests.length)}</span>
            </div>
            <ul className="flex flex-col gap-2.5">
              {today.quests.map((q) => (
                <li key={q.code} className="flex items-center gap-3" data-testid="quest" data-done={q.done} data-code={q.code}>
                  {q.done ? <Check className="size-5 text-kx-or-texte" aria-hidden /> : <Circle className="size-5 text-kl-muted" aria-hidden />}
                  <span className={q.done ? "text-kl-muted" : "text-kl-text"}>{q.label}</span>
                  <span className="sr-only">{q.done ? T.accueil.queteFaite : T.accueil.queteAFaire}</span>
                </li>
              ))}
            </ul>
            <p className={cn("text-[13px] font-medium", today.tokens.awarded_today ? "text-kx-or-texte" : "text-kl-muted")} data-testid="quest-hint">
              {today.tokens.awarded_today ? T.accueil.jetonGagne : T.accueil.quetesAide}
            </p>
          </Panel>

          <div className="kl-rise" style={rise(5)}>
            <TokenPanel balance={today.tokens.balance} perPack={today.tokens.per_pack} />
          </div>

          {/* Pioche miracle */}
          <Link
            href="/kollex/pioche"
            className="kl-rise kl-panel-edge flex items-center gap-4 rounded-kl-panel bg-kl-surface p-4 transition-colors hover:bg-kl-surface-2 sm:p-5"
            style={rise(6)}
            data-testid="miracle-shortcut"
          >
            <CardStackVisual className="w-10" />
            <div className="flex min-w-0 flex-1 flex-col text-left">
              <span className="font-semibold">{T.accueil.piocheTitre}</span>
              <Caption>
                {today.miracle.done && today.miracle.card ? T.accueil.piocheFaite(today.miracle.card.name) : T.accueil.piocheTexte}
              </Caption>
            </div>
            <ChevronRight className="size-5 shrink-0 text-kl-muted" aria-hidden />
          </Link>

          {board ? (
            <div className="kl-rise" style={rise(7)}>
              <MiniPodium rows={board} myId={session.membership.user_id} />
            </div>
          ) : null}

          <div className="kl-rise" style={rise(8)}>
            <ActivityFeed items={activity} rarities={rarities} serverNow={today.server_now} />
          </div>
        </div>

      </div>
    </EcranFrais>
  );
}

export default function PageKollex() {
  return (
    <Suspense fallback={<Squelette forme="kollex" />}>
      <HomeContent />
    </Suspense>
  );
}
