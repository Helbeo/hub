// /kollex/profil (K4b) : mon profil Kollex, repris de Kollex. Avatar, nom, rang, score,
// progression, paquets ouverts, vitrine, badges (obtenus, à obtenir, « X à découvrir »).
// Le nom est celui du HUB (non modifiable ici) ; la déconnexion est celle du HUB.
// Lien « Mes lots » (ticket d'or, K4c).
import { Suspense } from "react";
import { cacheLife } from "next/cache";
import Link from "next/link";
import { ChevronRight, Lock, Ticket } from "lucide-react";
import { Avatar } from "@/components/kollex/game/avatar";
import { Showcase } from "@/components/kollex/game/showcase";
import { BadgeIcon } from "@/components/kollex/ui/badge-icon";
import { Panel } from "@/components/kollex/ui/card";
import { Overline, ScreenTitle } from "@/components/kollex/ui/typography";
import { Squelette } from "@/components/squelette";
import { EcranFrais } from "@/components/kollex/ecran-frais";
import { VIE_ECRAN } from "@/lib/kollex/fraicheur";
import { getCollection, getLeaderboard, getMyBadges, getMyPacksOpened, getRarities } from "@/lib/kollex/game-data";
import { formatDateParis } from "@/lib/kollex/paris-time";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";

async function ProfileContent() {
  "use cache: private";
  cacheLife(VIE_ECRAN);
  const renduA = new Date().toISOString();
  const session = await exigerModule("kollex");
  const me = session.membership;
  const [board, col, badges, rarities, packsOpened] = await Promise.all([
    getLeaderboard(),
    getCollection(),
    getMyBadges(session),
    getRarities(),
    getMyPacksOpened(session),
  ]);
  const row = board.find((r) => r.user_id === me.user_id);
  const owned = "collection" in col ? col.collection.owned_count : 0;
  const total = "collection" in col ? col.collection.total_count : 0;
  const pct = total ? Math.floor((owned * 100) / total) : 0;

  // Sur ordinateur : identité, chiffres et vitrine à gauche ; badges à droite.
  return (
    <EcranFrais renduA={renduA} attente={<Squelette forme="jeu" />}>
      <div
        className="mx-auto flex w-full max-w-md flex-col gap-5 lg:grid lg:max-w-5xl lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-rows-[auto_auto_auto_1fr] lg:items-start lg:gap-x-12"
        data-testid="profile"
      >
        <Panel className="kl-rise kl-panel-feature px-(--card-spacing) lg:col-start-1" style={{ "--i": 0 } as React.CSSProperties}>
          <header className="flex items-center gap-4">
            <Avatar name={me.display_name} seed={me.user_id} size="xl" className="ring-2 ring-kl-line-strong ring-offset-2 ring-offset-kl-surface" />
            <ScreenTitle className="text-[26px] break-words sm:text-[32px]" data-testid="profile-name">{me.display_name}</ScreenTitle>
          </header>
          <dl className="grid grid-cols-3 divide-x divide-kl-line text-center">
            <div className="flex flex-col gap-1 px-1">
              <dt className="text-[13px] font-medium text-kl-muted">{T.profil.rang}</dt>
              <dd className="font-display text-xl font-bold whitespace-nowrap text-kx-or-texte tabular min-[400px]:text-2xl">
                {row ? (row.rank === 1 ? T.joueurs.premier : T.joueurs.rang(row.rank)) : "—"}
              </dd>
            </div>
            <div className="flex flex-col gap-1 px-1">
              <dt className="text-[13px] font-medium text-kl-muted">{T.profil.score}</dt>
              <dd className="font-display text-xl font-bold whitespace-nowrap tabular min-[400px]:text-2xl" data-testid="profile-score">{row?.score ?? 0}</dd>
            </div>
            <div className="flex flex-col gap-1 px-1">
              <dt className="text-[13px] font-medium text-kl-muted">{T.profil.collection}</dt>
              <dd className="font-display text-xl font-bold whitespace-nowrap tabular min-[400px]:text-2xl">{T.profil.progression(owned, total)}</dd>
              <dd className="text-[13px] text-kl-muted tabular">{T.profil.pourcentage(pct)}</dd>
            </div>
          </dl>
          <dl className="grid grid-cols-2 divide-x divide-kl-line border-t border-kl-line pt-4 text-center">
            <div className="flex flex-col gap-1 px-1">
              <dt className="text-[13px] font-medium text-kl-muted">{T.profil.paquetsOuverts}</dt>
              <dd className="font-display text-xl font-bold whitespace-nowrap tabular min-[400px]:text-2xl" data-testid="profile-packs">{packsOpened}</dd>
            </div>
            <div className="flex flex-col gap-1 px-1">
              <dt className="text-[13px] font-medium text-kl-muted">{T.profil.badgesObtenus}</dt>
              <dd className="font-display text-xl font-bold whitespace-nowrap tabular min-[400px]:text-2xl" data-testid="profile-badges">{badges.obtained.length}</dd>
            </div>
          </dl>
        </Panel>

        {"collection" in col ? (
          <Showcase title={T.profil.vitrine} cards={col.collection.cards} rarities={rarities} href="/kollex/collection" className="lg:col-start-1" />
        ) : null}

        <Link
          href="/kollex/profil/lots"
          className="flex min-h-14 items-center gap-3 rounded-kl-panel bg-kl-surface px-4 py-3 font-semibold transition-colors hover:bg-kl-surface-2 lg:col-start-1"
          data-testid="link-my-lots"
        >
          <Ticket className="size-5 text-kx-or-texte" aria-hidden />
          <span className="flex-1">{T.lots.lien}</span>
          <ChevronRight className="size-5 text-kl-muted" aria-hidden />
        </Link>

        <section className="flex flex-col gap-3 lg:col-start-2 lg:row-span-4 lg:row-start-1" data-testid="my-badges">
          <Overline as="h2">{T.badges.titre}</Overline>
          {badges.obtained.length === 0 ? <p className="text-kl-muted">{T.badges.aucun}</p> : null}
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {badges.obtained.map((b, i) => (
              <li key={b.id} className="kl-rise kl-panel-edge flex flex-col items-center gap-2 rounded-kl-panel bg-kl-surface px-2 py-4 text-center" style={{ "--i": i } as React.CSSProperties} data-testid="badge-obtained">
                <BadgeIcon icon={b.icon} size="md" className="ring-1 ring-kx-or/40 ring-offset-4 ring-offset-kl-surface" />
                <span className="text-sm leading-tight font-semibold">{b.name}</span>
                <span className="text-[12px] text-kl-muted">{T.badges.obtenuLe(formatDateParis(b.obtained_at))}</span>
              </li>
            ))}
            {badges.locked.map((b) => (
              <li key={b.id} className="flex flex-col items-center gap-2 rounded-kl-panel border border-dashed border-kl-line px-2 py-4 text-center" data-testid="badge-locked">
                <BadgeIcon icon={b.icon} size="md" locked />
                <span className="text-sm leading-tight font-semibold text-kl-text-2">{b.name}</span>
                {b.description ? <span className="text-[12px] leading-snug text-kl-muted">{b.description}</span> : null}
              </li>
            ))}
            <li className="flex flex-col items-center justify-center gap-2 rounded-kl-panel border border-dashed border-kl-line px-2 py-4 text-center text-[13px] text-kl-muted" data-testid="secrets-left">
              <span aria-hidden className="inline-flex size-12 shrink-0 items-center justify-center rounded-kl-pill bg-kl-surface-2">
                <Lock className="size-6" />
              </span>
              {T.badges.secretsRestants(badges.secretsLeft)}
            </li>
          </ul>
        </section>
      </div>
    </EcranFrais>
  );
}

export default function PageProfil() {
  return (
    <Suspense fallback={<Squelette forme="jeu" />}>
      <ProfileContent />
    </Suspense>
  );
}
