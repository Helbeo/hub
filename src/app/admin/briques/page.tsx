// /admin/briques (migration 43) : briques ouvertes au CSE par la plateforme, que l'admin
// affiche ou masque pour tout son espace. Lecture sous RLS, filtrée sur le CSE
// (src/lib/modules.ts) ; écriture par la base (actions.ts). Contenu produit après exigerAdmin().
import { Suspense } from "react";
import { BriquesAdmin } from "@/components/admin/briques-admin";
import { classeTitre } from "@/components/ecran-cse";
import { Squelette } from "@/components/squelette";
import { exigerAdmin } from "@/lib/espace-admin";
import { briquesDuCse } from "@/lib/modules";

export default function PageBriques() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  await exigerAdmin();
  const briques = await briquesDuCse();
  return (
    <>
      <h1 className={classeTitre}>Briques</h1>
      <p className="text-sm text-kl-text-2">
        Choisissez ce que voient vos salariés. Une brique masquée disparaît de l&apos;accueil et de l&apos;administration, pour tout le monde ; son
        contenu est gardé et revient quand vous l&apos;affichez de nouveau.
      </p>
      <BriquesAdmin briques={briques} />
    </>
  );
}
