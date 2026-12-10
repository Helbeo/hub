// /admin/elus/nouveau (migration 31) : ajouter un élu du CSE.
// Rubrique non activée → introuvable. Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireElu } from "@/components/admin/elus-admin";
import { classeTitre } from "@/components/ecran-cse";
import { rubriqueActive } from "@/lib/elus";
import { exigerAdmin } from "@/lib/espace-admin";
import { Squelette } from "@/components/squelette";

export default function PageNouvelElu() {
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
      <Link href="/admin/elus" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Tous les élus</Link>
      <h1 className={classeTitre}>Nouvel élu</h1>
      <FormulaireElu valeurs={null} />
    </>
  );
}
