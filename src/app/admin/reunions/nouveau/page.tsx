// /admin/reunions/nouveau (migration 33) : publier un compte rendu du CSE.
// Rubrique non activée → introuvable. Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireCompteRendu } from "@/components/admin/reunions-admin";
import { classeTitre } from "@/components/ecran-cse";
import { rubriqueActive } from "@/lib/reunions";
import { exigerAdmin } from "@/lib/espace-admin";
import { Squelette } from "@/components/squelette";

export default function PageNouveauCompteRendu() {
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
      <Link href="/admin/reunions" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Tous les comptes rendus</Link>
      <h1 className={classeTitre}>Nouveau compte rendu</h1>
      <FormulaireCompteRendu valeurs={null} />
    </>
  );
}
