// /kollex/paquet/<id> (K4a) : récapitulatif d'un de mes paquets (aussi après un rechargement
// pendant l'animation), repris de Kollex. get_pack refuse un paquet qui n'est pas le mien.
import { Suspense } from "react";
import Link from "next/link";
import { PackRecap } from "@/components/kollex/game/pack-recap";
import { Squelette } from "@/components/squelette";
import { getPack, getRarities } from "@/lib/kollex/game-data";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";

async function Contenu({ params }: PageProps<"/kollex/paquet/[packId]">) {
  await exigerModule("kollex");
  const { packId } = await params;
  const valide = /^[0-9a-f-]{36}$/i.test(packId);
  const [res, rarities] = await Promise.all([valide ? getPack(packId) : Promise.resolve({ error: "Ce paquet est introuvable." }), getRarities()]);
  if ("error" in res) {
    return (
      <div className="mx-auto flex max-w-sm flex-col items-center gap-4 py-10 text-center">
        <p role="alert" className="rounded-kl-panel bg-kl-surface px-4 py-3 text-sm font-medium text-kl-danger">{res.error}</p>
        <Link href="/kollex" className="text-sm underline underline-offset-4">{T.paquet.retourAccueil}</Link>
      </div>
    );
  }
  return <PackRecap pack={res.pack} rarities={rarities} />;
}

export default function PagePaquet(props: PageProps<"/kollex/paquet/[packId]">) {
  return (
    <Suspense fallback={<Squelette forme="kollex" />}>
      <Contenu {...props} />
    </Suspense>
  );
}
