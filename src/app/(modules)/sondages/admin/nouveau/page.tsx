// /sondages/admin/nouveau (migration 28) : créer un sondage du CSE.
// Garde du module puis rôle admin ; tout le contenu est produit après.
import { Suspense } from "react";
import Link from "next/link";
import { FormulaireSondage } from "@/components/sondages/sondages-admin";
import { classeTitre } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";
import { exigerAdminSondages } from "@/lib/sondages";
import { jourParis } from "@/lib/sondages-regles";
import { Squelette } from "@/components/squelette";

export default function PageNouveauSondage() {
  return (
    <Suspense fallback={<Squelette forme="formulaire" />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  exigerAdminSondages(await exigerModule("sondages"));
  return (
    <>
      <Link href="/sondages/admin" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Tous les sondages</Link>
      <h1 className={classeTitre}>Nouveau sondage</h1>
      <FormulaireSondage valeurs={null} minDate={jourParis(new Date())} />
    </>
  );
}
