// /admin/elus/commissions/nouvelle (migration 29) : créer une commission du CSE.
// Rubrique non activée → introuvable. Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireCommission } from "@/components/admin/elus-admin";
import { classeTitre } from "@/components/ecran-cse";
import { elusDuCse, rubriqueActive } from "@/lib/elus";
import { exigerAdmin } from "@/lib/espace-admin";
import { Squelette } from "@/components/squelette";

export default function PageNouvelleCommission() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  const session = await exigerAdmin();
  if (!(await rubriqueActive())) notFound();
  const elus = await elusDuCse(session);
  return (
    <>
      <Link href="/admin/elus" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Élus et commissions</Link>
      <h1 className={classeTitre}>Nouvelle commission</h1>
      <FormulaireCommission valeurs={null} elus={elus.map((e) => ({ id: e.id, nom: e.full_name, mandat: e.mandate }))} />
    </>
  );
}
