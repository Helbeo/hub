// /admin/reunions/[id] (migration 33) : modifier un compte rendu du CSE (texte, PDF), le
// supprimer (avec confirmation). Compte rendu inconnu, d'un autre CSE, identifiant mal formé
// ou rubrique non activée → introuvable. Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireCompteRendu, SuppressionCompteRendu } from "@/components/admin/reunions-admin";
import { classeTitre } from "@/components/ecran-cse";
import { compteRenduDuCse, rubriqueActive } from "@/lib/reunions";
import { exigerAdmin } from "@/lib/espace-admin";
import { Squelette } from "@/components/squelette";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageCompteRendu({ params }: PageProps<"/admin/reunions/[id]">) {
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
  const c = await compteRenduDuCse(session, id);
  if (!c) notFound();
  return (
    <>
      <Link href="/admin/reunions" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Tous les comptes rendus</Link>
      <h1 className={classeTitre}>{c.title}</h1>
      <FormulaireCompteRendu
        valeurs={{ id: c.id, titre: c.title, date: c.meeting_date, type: c.kind, resume: c.summary ?? "", pdfUrl: c.pdfUrl, aUnPdf: Boolean(c.file_path) }}
      />
      <SuppressionCompteRendu id={c.id} titre={c.title} />
    </>
  );
}
