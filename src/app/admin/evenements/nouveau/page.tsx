// /admin/evenements/nouveau (migration 20) : créer un événement du CSE.
// Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { FormulaireEvenement } from "@/components/admin/evenements-admin";
import { classeTitre } from "@/components/ecran-cse";
import { exigerAdmin } from "@/lib/espace-admin";
import { aujourdhuiParis } from "@/lib/invitations";
import { Squelette } from "@/components/squelette";

export default function PageNouvelEvenement() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  await exigerAdmin();
  return (
    <>
      <Link href="/admin/evenements" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Tous les événements</Link>
      <h1 className={classeTitre}>Nouvel événement</h1>
      <FormulaireEvenement valeurs={null} minDate={aujourdhuiParis(new Date())} />
    </>
  );
}
