// /annonces/nouvelle (migration 29) : publier une petite annonce, de toutes pièces ou en
// collant le lien d'une annonce déjà en ligne (Leboncoin, Vinted…). Garde du module.
import { Suspense } from "react";
import Link from "next/link";
import { FormulaireAnnonce, VALEURS_VIDES } from "@/components/annonces/formulaire-annonce";
import { classeTitre } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";
import { Squelette } from "@/components/squelette";

export default function PageNouvelleAnnonce() {
  return (
    <Suspense fallback={<Squelette forme="formulaire" />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  await exigerModule("annonces");
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <Link href="/annonces" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Toutes les annonces</Link>
      <h1 className={classeTitre}>Publier une annonce</h1>
      <FormulaireAnnonce initiales={VALEURS_VIDES} />
    </section>
  );
}
