// /admin/droits/[id] (migration 34) : modifier une fiche du CSE (texte, PDF), la supprimer
// (avec confirmation). Fiche inconnue, d'un autre CSE, identifiant mal formé
// ou rubrique non activée → introuvable. Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireFiche, SuppressionFiche } from "@/components/admin/droits-admin";
import { classeTitre } from "@/components/ecran-cse";
import { ficheDuCse, rubriqueActive } from "@/lib/droits";
import { exigerAdmin } from "@/lib/espace-admin";
import { Squelette } from "@/components/squelette";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageFiche({ params }: PageProps<"/admin/droits/[id]">) {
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
  const c = await ficheDuCse(session, id);
  if (!c) notFound();
  return (
    <>
      <Link href="/admin/droits" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Toutes les fiches</Link>
      <h1 className={classeTitre}>{c.title}</h1>
      <FormulaireFiche valeurs={{ id: c.id, theme: c.topic, question: c.title, reponse: c.body ?? "", pdfUrl: c.pdfUrl, aUnPdf: Boolean(c.file_path) }} />
      <SuppressionFiche id={c.id} question={c.title} />
    </>
  );
}
