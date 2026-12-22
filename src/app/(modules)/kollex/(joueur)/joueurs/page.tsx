// /kollex/joueurs (K4b) : joueurs du CSE (nom, avatar, score, rang, nombre de badges), repris de Kollex.
import { Suspense } from "react";
import { cacheLife } from "next/cache";
import { PlayerList } from "@/components/kollex/game/player-list";
import { ScreenTitle } from "@/components/kollex/ui/typography";
import { Squelette } from "@/components/squelette";
import { EcranFrais } from "@/components/kollex/ecran-frais";
import { VIE_ECRAN } from "@/lib/kollex/fraicheur";
import { getBadgeCounts, getLeaderboard } from "@/lib/kollex/game-data";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";

async function PlayersContent() {
  "use cache: private";
  cacheLife(VIE_ECRAN);
  const renduA = new Date().toISOString();
  const session = await exigerModule("kollex");
  const [board, badges] = await Promise.all([getLeaderboard(), getBadgeCounts(session)]);
  const me = session.membership.user_id;
  const players = board
    .map((r) => ({ user_id: r.user_id, display_name: r.display_name, score: r.score, rank: r.rank, badges: badges.get(r.user_id) ?? 0, is_me: r.user_id === me }))
    .sort((a, b) => a.display_name.localeCompare(b.display_name, "fr"));
  return (
    <EcranFrais renduA={renduA} attente={<Squelette forme="liste" />}>
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 lg:max-w-2xl">
        <ScreenTitle>{T.joueurs.titre}</ScreenTitle>
        <PlayerList players={players} />
      </div>
    </EcranFrais>
  );
}

export default function PageJoueurs() {
  return (
    <Suspense fallback={<Squelette forme="liste" />}>
      <PlayersContent />
    </Suspense>
  );
}
