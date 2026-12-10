// /admin/elus/commissions/[id] (migration 31) : modifier une commission du CSE (nom, rôle,
// membres, présidence), la supprimer (avec confirmation). Commission inconnue, d'un autre
// CSE, identifiant mal formé ou rubrique non activée → introuvable.
// Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireCommission, SuppressionCommission } from "@/components/admin/elus-admin";
import { classeTitre } from "@/components/ecran-cse";
import { commissionDuCse, elusDuCse, rubriqueActive } from "@/lib/elus";
import { exigerAdmin } from "@/lib/espace-admin";
import { Squelette } from "@/components/squelette";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageCommission({ params }: PageProps<"/admin/elus/commissions/[id]">) {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu params={params} />
    </Suspense>
  );
}

async function Contenu({ params }: { params: Promise<{ id: string }> }) {
  const session = await exigerAdmin();
  if (!(await rubriqueActive())) notFound();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [c, elus] = await Promise.all([commissionDuCse(session, id), elusDuCse(session)]);
  if (!c) notFound();

  return (
    <>
      <Link href="/admin/elus" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Élus et commissions</Link>
      <h1 className={classeTitre}>{c.name}</h1>
      <FormulaireCommission
        valeurs={{ id: c.id, nom: c.name, description: c.description ?? "", membres: c.membres, president: c.president }}
        elus={elus.map((e) => ({ id: e.id, nom: e.full_name, mandat: e.mandate }))}
      />
      <SuppressionCommission id={c.id} nom={c.name} />
    </>
  );
}
