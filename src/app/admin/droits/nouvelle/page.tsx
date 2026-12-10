// /admin/droits/nouvelle (migration 34) : publier une fiche « Vos droits » du CSE.
// Rubrique non activée → introuvable. Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireFiche } from "@/components/admin/droits-admin";
import { classeTitre } from "@/components/ecran-cse";
import { rubriqueActive } from "@/lib/droits";
import { exigerAdmin } from "@/lib/espace-admin";
import { Squelette } from "@/components/squelette";

export default function PageNouvelleFiche() {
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
      <Link href="/admin/droits" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Toutes les fiches</Link>
      <h1 className={classeTitre}>Nouvelle fiche</h1>
      <FormulaireFiche valeurs={null} />
    </>
  );
}
