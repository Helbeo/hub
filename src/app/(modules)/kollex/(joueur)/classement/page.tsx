// /kollex/classement (K4b) : classement du CSE, repris de Kollex. Deux onglets (retouche 15 de
// Kollex) : « Ce mois-ci » (par défaut, get_monthly_leaderboard) et « Général » (get_leaderboard).
// Barème lu dans `rarities`, bonus « rareté complétée » dans les réglages (get_settings).
import { Suspense } from "react";
import { cacheLife } from "next/cache";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { BoardPodium, type PodiumEntry } from "@/components/kollex/game/board-podium";
import { LeaderboardList } from "@/components/kollex/game/leaderboard-list";
import { RarityChip } from "@/components/kollex/ui/rarity-chip";
import { ScreenTitle } from "@/components/kollex/ui/typography";
import { Squelette } from "@/components/squelette";
import { EcranFrais } from "@/components/kollex/ecran-frais";
import { VIE_ECRAN } from "@/lib/kollex/fraicheur";
import { getCollection, getLeaderboard, getMonthlyLeaderboard, getRarities, getSettings, getToday } from "@/lib/kollex/game-data";
import { formatMonthParis } from "@/lib/kollex/paris-time";
import { exigerModule } from "@/lib/modules";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

type View = "mois" | "general";

async function BoardContent({ view }: { view: View }) {
  "use cache: private";
  cacheLife(VIE_ECRAN);
  const renduA = new Date().toISOString();
  const session = await exigerModule("kollex");
  const [rarities, settings, rows, today] = await Promise.all([
    getRarities(),
    getSettings(),
    view === "mois" ? getMonthlyLeaderboard() : getLeaderboard(),
    getToday(),
  ]);
  const meId = session.membership.user_id;
  const bonus = settings.rarity_complete_bonus_points ?? 0;
  // Podium : la plus belle carte de chacun des 3 premiers (collections visibles par tout le CSE).
  const podium: PodiumEntry[] = await Promise.all(
    rows.slice(0, 3).map(async (r) => {
      const col = await getCollection(r.user_id);
      const best = "collection" in col
        ? col.collection.cards
            .filter((c) => c.copies > 0 && c.name)
            .sort((a, b) => b.rarity_id - a.rarity_id || (b.first_obtained_at ?? "").localeCompare(a.first_obtained_at ?? ""))[0]
        : undefined;
      return {
        user_id: r.user_id,
        display_name: r.display_name,
        score: r.score,
        rank: r.rank,
        best: best ? { number: best.number, name: best.name ?? "", image_path: best.image_path ?? null, rarity_id: best.rarity_id } : null,
      };
    }),
  );
  const explication = view === "mois" ? T.classement.explicationMois(formatMonthParis(today.server_now)) : T.classement.explication;

  return (
    <EcranFrais renduA={renduA} attente={<Squelette forme="liste" />}>
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 lg:max-w-2xl">
        <ScreenTitle>{T.classement.titre}</ScreenTitle>

        <nav className="grid grid-cols-2 gap-1 rounded-kl-control bg-kl-surface p-1" aria-label={T.classement.titre} data-testid="board-tabs">
          {(["mois", "general"] as const).map((v) => (
            <Link
              key={v}
              href={v === "mois" ? "/kollex/classement" : "/kollex/classement?vue=general"}
              replace
              scroll={false}
              aria-current={view === v ? "page" : undefined}
              className={cn(
                "flex h-11 items-center justify-center rounded-[9px] text-sm font-semibold transition-colors",
                view === v ? "bg-kx-or-doux text-kx-or-texte" : "text-kl-muted hover:text-kl-text",
              )}
              data-testid={`board-tab-${v}`}
            >
              {T.classement.onglets[v]}
            </Link>
          ))}
        </nav>

        <BoardPodium entries={podium} rarities={rarities} meId={meId} />

        <details className="group kl-panel-edge rounded-kl-panel bg-kl-surface text-[13px] text-kl-muted" data-testid="scoring">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2 text-sm font-semibold text-kl-text-2 [&::-webkit-details-marker]:hidden">
            {T.classement.commentMarquer}
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="flex flex-col gap-2 px-4 pb-4">
            <p>{explication}</p>
            <ul className="flex flex-wrap gap-1.5" aria-label={T.classement.bareme}>
              {rarities.map((r) => (
                <li key={r.id} className="flex items-center gap-1.5">
                  <RarityChip rarity={r} />
                  <span className="text-kl-text-2 tabular">{T.classement.points(r.points)}</span>
                </li>
              ))}
            </ul>
            {bonus > 0 ? <p>{T.classement.bonusRarete(bonus)}</p> : null}
          </div>
        </details>

        <LeaderboardList
          rows={rows.map((r) => ({ user_id: r.user_id, display_name: r.display_name, score: r.score, rank: r.rank, distinct_cards: r.distinct_cards }))}
          meId={meId}
          month={view === "mois"}
        />
      </div>
    </EcranFrais>
  );
}

async function Board({ searchParams }: PageProps<"/kollex/classement">) {
  const vue = (await searchParams).vue;
  return <BoardContent view={vue === "general" ? "general" : "mois"} />;
}

export default function PageClassement(props: PageProps<"/kollex/classement">) {
  return (
    <Suspense fallback={<Squelette forme="liste" />}>
      <Board {...props} />
    </Suspense>
  );
}
