// /kollex/joueurs/[userId] (K4b) : fiche d'un collègue, reprise de Kollex. Score, rang, badges
// obtenus, vitrine et collection. Badge secret que je n'ai pas : « Badge secret », sans nom ni
// icône (la base les cache). « Proposer un échange » sur ses cartes si les échanges sont ouverts (K4c).
// Joueur inconnu ou d'un autre CSE : message de la base (get_collection), rien n'est révélé.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Lock } from "lucide-react";
import { Avatar } from "@/components/kollex/game/avatar";
import { Showcase } from "@/components/kollex/game/showcase";
import { CollectionView } from "@/components/kollex/game/collection-view";
import { BadgeIcon } from "@/components/kollex/ui/badge-icon";
import { Overline, ScreenTitle } from "@/components/kollex/ui/typography";
import { buttonVariants } from "@/components/ui/button";
import { Squelette } from "@/components/squelette";
import { getBadgeCounts, getCollection, getLeaderboard, getLockedCards, getPlayerBadges, getRarities, getToday } from "@/lib/kollex/game-data";
import { getTradeStatus } from "@/lib/kollex/trades";
import { formatDateParis } from "@/lib/kollex/paris-time";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";
import { cn } from "@/lib/utils";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function PlayerContent({ params }: PageProps<"/kollex/joueurs/[userId]">) {
  const session = await exigerModule("kollex");
  const { userId } = await params;
  if (!UUID.test(userId)) notFound();
  const [res, rarities, board, counts] = await Promise.all([getCollection(userId), getRarities(), getLeaderboard(), getBadgeCounts(session)]);
  const back = (
    <Link href="/kollex/joueurs" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-3 w-fit")}>
      <ChevronLeft aria-hidden />
      {T.joueurs.retour}
    </Link>
  );
  if ("error" in res) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <p role="alert" className="text-sm font-medium text-kl-danger">{res.error}</p>
      </div>
    );
  }
  const c = res.collection;
  const row = board.find((r) => r.user_id === userId);
  const [badges, locked, status, today] = await Promise.all([getPlayerBadges(session, userId), getLockedCards(userId), getTradeStatus(), getToday()]);
  const trade = !c.user.is_me && status
    ? { ownerId: userId, enabled: status.trades_enabled, nextOfferAt: status.next_offer_at, serverNow: today.server_now }
    : undefined;

  return (
    <div className="flex flex-col gap-5" data-testid="player-profile">
      {back}
      <header className="flex items-center gap-4">
        <Avatar name={c.user.display_name} seed={c.user.id} size="xl" />
        <div className="flex flex-col">
          <ScreenTitle className="text-[28px] sm:text-[36px]">{c.user.display_name}</ScreenTitle>
          {row ? (
            <p className="text-[15px] font-medium text-kl-muted tabular">
              {row.rank === 1 ? T.joueurs.premier : T.joueurs.rang(row.rank)} · {T.joueurs.points(row.score)} · {T.joueurs.badges(counts.get(userId) ?? 0)}
            </p>
          ) : null}
        </div>
      </header>

      <Showcase title={T.profil.vitrineDe(c.user.display_name)} cards={c.cards} rarities={rarities} href="#collection" />

      <section className="flex flex-col gap-2">
        <Overline as="h2">{T.joueurs.badgesTitre}</Overline>
        {badges.length === 0 ? (
          <p className="text-kl-muted">{T.joueurs.aucunBadge}</p>
        ) : (
          <ul className="flex flex-wrap gap-2" data-testid="player-badges">
            {badges.map((b) => (
              <li key={b.badge_id} className="flex items-center gap-2.5 rounded-kl-panel bg-kl-surface py-2 pr-4 pl-2" title={b.badge?.description ?? undefined}>
                {b.badge ? (
                  <BadgeIcon icon={b.badge.icon} size="sm" />
                ) : (
                  <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-kl-pill bg-kl-surface-2 text-kl-muted">
                    <Lock className="size-[18px]" />
                  </span>
                )}
                <span className="flex flex-col">
                  <span className="text-sm font-semibold">{b.badge?.name ?? T.joueurs.badgeSecret}</span>
                  <span className="text-[13px] text-kl-muted">{T.joueurs.obtenuLe(formatDateParis(b.obtained_at))}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="collection" className="flex scroll-mt-4 flex-col gap-2">
        <Overline as="h2">{T.collection.titreDe(c.user.display_name)}</Overline>
        <CollectionView collection={c} rarities={rarities} locked={locked} trade={trade} />
      </section>
    </div>
  );
}

export default function PageJoueur(props: PageProps<"/kollex/joueurs/[userId]">) {
  return (
    <Suspense fallback={<Squelette forme="jeu" />}>
      <PlayerContent {...props} />
    </Suspense>
  );
}
