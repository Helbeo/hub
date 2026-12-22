// /kollex/collection (K4b) : mon classeur, repris de Kollex. Cartes, filtres, fiche d'une carte
// (get_collection) ; cartes engagées dans une offre d'échange signalées (get_locked_cards).
import { Suspense } from "react";
import Link from "next/link";
import { Users } from "lucide-react";
import { CollectionView } from "@/components/kollex/game/collection-view";
import { buttonVariants } from "@/components/ui/button";
import { ScreenTitle } from "@/components/kollex/ui/typography";
import { Squelette } from "@/components/squelette";
import { getCollection, getLockedCards, getRarities } from "@/lib/kollex/game-data";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";

async function CollectionContent() {
  await exigerModule("kollex");
  const [res, rarities, locked] = await Promise.all([getCollection(), getRarities(), getLockedCards()]);
  if ("error" in res) return <p role="alert" className="text-sm font-medium text-kl-danger">{res.error}</p>;
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <ScreenTitle>{T.collection.titre}</ScreenTitle>
        <Link href="/kollex/joueurs" className={buttonVariants({ variant: "outline", size: "sm" })} data-testid="link-players">
          <Users aria-hidden />
          {T.collection.collegues}
        </Link>
      </header>
      <CollectionView collection={res.collection} rarities={rarities} locked={locked} />
    </div>
  );
}

export default function PageCollection() {
  return (
    <Suspense fallback={<Squelette forme="jeu" />}>
      <CollectionContent />
    </Suspense>
  );
}
