// /admin/elus/elections/[id]/listes/nouvelle (migration 32) : ajouter une liste de candidats
// à une élection du CSE. Élection inconnue, d'un autre CSE ou rubrique non activée →
// introuvable. Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireListe } from "@/components/admin/elections-admin";
import { classeTitre } from "@/components/ecran-cse";
import { electionDuCse, rubriqueActive } from "@/lib/elus";
import { exigerAdmin } from "@/lib/espace-admin";
import { Squelette } from "@/components/squelette";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageNouvelleListe({ params }: PageProps<"/admin/elus/elections/[id]/listes/nouvelle">) {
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
  const e = await electionDuCse(session, id);
  if (!e) notFound();
  return (
    <>
      <Link href={`/admin/elus/elections/${e.id}`} className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← {e.title}</Link>
      <h1 className={classeTitre}>Nouvelle liste</h1>
      <FormulaireListe electionId={e.id} valeurs={null} />
    </>
  );
}
