// /kollex/paquet/ouvrir (K4a) : ouverture d'un paquet, du jour ou bonus (?bonus=<grant_id>),
// reprise de Kollex. Si le paquet a déjà été ouvert (rechargement, retour arrière), on montre
// son récapitulatif : jamais un second tirage (la base le refuse de toute façon).
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PackOpeningPage } from "@/components/kollex/game/opening/pack-opening";
import { Squelette } from "@/components/squelette";
import { getRarities, getToday, packOfGrant } from "@/lib/kollex/game-data";
import { musicEnabled } from "@/lib/kollex/opening/config";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";

async function Contenu({ searchParams }: PageProps<"/kollex/paquet/ouvrir">) {
  const session = await exigerModule("kollex");
  const params = await searchParams;
  const grantId = typeof params.bonus === "string" ? params.bonus : null;
  const [today, rarities] = await Promise.all([getToday(), getRarities()]);
  if (!today.launched) redirect("/kollex");

  if (grantId) {
    if (!today.bonus_packs.some((b) => b.grant_id === grantId)) {
      const packId = /^[0-9a-f-]{36}$/i.test(grantId) ? await packOfGrant(session, grantId) : null;
      if (packId) redirect(`/kollex/paquet/${packId}`);
      return (
        <div className="mx-auto flex max-w-sm flex-col items-center gap-4 py-10 text-center">
          <p role="alert" className="rounded-kl-panel bg-kl-surface px-4 py-3 text-sm font-medium text-kl-danger">{T.paquet.bonusIndisponible}</p>
          <Link href="/kollex" className="text-sm underline underline-offset-4">{T.paquet.retourAccueil}</Link>
        </div>
      );
    }
  } else if (today.daily_pack.opened && today.daily_pack.pack_id) {
    redirect(`/kollex/paquet/${today.daily_pack.pack_id}`);
  }

  return <PackOpeningPage grantId={grantId} rarities={rarities} music={musicEnabled(process.env)} />;
}

export default function PageOuvrirPaquet(props: PageProps<"/kollex/paquet/ouvrir">) {
  return (
    <Suspense fallback={<Squelette forme="kollex" />}>
      <Contenu {...props} />
    </Suspense>
  );
}
