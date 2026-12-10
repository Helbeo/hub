// /admin/elus/elections/nouvelle (migration 32) : créer une élection du CSE.
// Rubrique non activée → introuvable. Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireElection } from "@/components/admin/elections-admin";
import { classeTitre } from "@/components/ecran-cse";
import { rubriqueActive } from "@/lib/elus";
import { exigerAdmin } from "@/lib/espace-admin";
import { Squelette } from "@/components/squelette";

export default function PageNouvelleElection() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  await exigerAdmin();
  if (!(await rubriqueActive())) notFound();
  return (
    <>
      <Link href="/admin/elus" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Élus et élections</Link>
      <h1 className={classeTitre}>Nouvelle élection</h1>
      <FormulaireElection valeurs={null} />
    </>
  );
}
