// /kollex/admin/reglages (K5a) : réglages du jeu du CSE, repris de Kollex : échanges ouverts ou
// non (fermer annule les offres en attente, update_settings).
import { Suspense } from "react";
import { classeTitre } from "@/components/ecran-cse";
import { TradesToggle } from "@/components/kollex/admin/trades-toggle";
import { Squelette } from "@/components/squelette";
import { exigerAdminKollex, lireEtatJeu } from "@/lib/kollex/admin";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";

async function Contenu() {
  const session = exigerAdminKollex(await exigerModule("kollex"));
  const etat = await lireEtatJeu(session);
  return (
    <section className="flex w-full max-w-2xl flex-col gap-4">
      <h1 className={classeTitre}>{T.reglages.titre}</h1>
      <TradesToggle enabled={etat.tradesEnabled} />
    </section>
  );
}

export default function PageReglages() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}
