// /admin/avantages/[id] (migration 26) : modifier un avantage du CSE, le supprimer (avec
// confirmation). Avantage inconnu, d'un autre CSE, identifiant mal formé ou brique non
// activée → introuvable. Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireAvantage, SuppressionAvantage } from "@/components/admin/avantages-admin";
import { classeTitre } from "@/components/ecran-cse";
import { avantageDuCse, briqueActive } from "@/lib/avantages";
import { libelleCategorie } from "@/lib/avantages-regles";
import { exigerAdmin } from "@/lib/espace-admin";
import { aujourdhuiParis } from "@/lib/invitations";
import { Squelette } from "@/components/squelette";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageAvantage({ params }: PageProps<"/admin/avantages/[id]">) {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu params={params} />
    </Suspense>
  );
}

async function Contenu({ params }: { params: Promise<{ id: string }> }) {
  const session = await exigerAdmin();
  if (!(await briqueActive())) notFound();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const a = await avantageDuCse(session, id);
  if (!a) notFound();

  return (
    <>
      <Link href="/admin/avantages" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Tous les avantages</Link>
      <div className="flex flex-col gap-1">
        <h1 className={classeTitre}>{a.title}</h1>
        <p className="text-sm text-kl-text-2">{libelleCategorie(a.category)}</p>
      </div>
      <FormulaireAvantage
        minDate={aujourdhuiParis(new Date())}
        valeurs={{
          id: a.id,
          titre: a.title,
          categorie: a.category,
          description: a.description ?? "",
          code: a.promo_code ?? "",
          lien: a.url ?? "",
          fin: a.valid_until ?? "",
        }}
      />
      <SuppressionAvantage id={a.id} titre={a.title} />
    </>
  );
}
