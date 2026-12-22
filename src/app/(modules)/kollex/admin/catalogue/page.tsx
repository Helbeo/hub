// /kollex/admin/catalogue (K5a) : exclusions du catalogue par l'admin du CSE, reprises de
// Kollex. Minimum de cartes tirables par rareté vérifié par la base (set_card_exclusion).
import { Suspense } from "react";
import { classeTitre } from "@/components/ecran-cse";
import { ExclusionGrid } from "@/components/kollex/admin/exclusion-grid";
import { Squelette } from "@/components/squelette";
import { exigerAdminKollex, lireCatalogueAdmin, lireEtatJeu } from "@/lib/kollex/admin";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";

async function Contenu() {
  const session = exigerAdminKollex(await exigerModule("kollex"));
  const [{ cartes, quotas }, etat] = await Promise.all([lireCatalogueAdmin(session), lireEtatJeu(session)]);
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className={classeTitre}>{T.catalogueAdmin.titre}</h1>
        <p className="text-sm text-kl-muted">{T.catalogueAdmin.intro}</p>
      </header>
      <ExclusionGrid cards={cartes.map((c) => ({ ...c, category: c.category ?? "" }))} quotas={quotas} launched={Boolean(etat.launchedAt)} />
    </div>
  );
}

export default function PageCatalogueAdmin() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}
