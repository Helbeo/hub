// /admin/avantages/nouveau (migration 26) : publier un avantage du CSE.
// Brique non activée → introuvable. Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireAvantage } from "@/components/admin/avantages-admin";
import { classeTitre } from "@/components/ecran-cse";
import { briqueActive } from "@/lib/avantages";
import { exigerAdmin } from "@/lib/espace-admin";
import { aujourdhuiParis } from "@/lib/invitations";
import { Squelette } from "@/components/squelette";

export default function PageNouvelAvantage() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  await exigerAdmin();
  if (!(await briqueActive())) notFound();
  return (
    <>
      <Link href="/admin/avantages" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Tous les avantages</Link>
      <h1 className={classeTitre}>Nouvel avantage</h1>
      <FormulaireAvantage valeurs={null} minDate={aujourdhuiParis(new Date())} />
    </>
  );
}
