// /admin/elus/[id] (migration 31) : modifier un élu du CSE, le retirer (avec confirmation).
// Élu inconnu, d'un autre CSE, identifiant mal formé ou rubrique non activée → introuvable.
// Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireElu, SuppressionElu } from "@/components/admin/elus-admin";
import { classeTitre } from "@/components/ecran-cse";
import { eluDuCse, rubriqueActive } from "@/lib/elus";
import { libelleMandat } from "@/lib/elus-regles";
import { exigerAdmin } from "@/lib/espace-admin";
import { Squelette } from "@/components/squelette";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageElu({ params }: PageProps<"/admin/elus/[id]">) {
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
  const e = await eluDuCse(session, id);
  if (!e) notFound();

  return (
    <>
      <Link href="/admin/elus" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Tous les élus</Link>
      <div className="flex flex-col gap-1">
        <h1 className={classeTitre}>{e.full_name}</h1>
        <p className="text-sm text-kl-text-2">{[e.office, libelleMandat(e.mandate)].filter(Boolean).join(" · ")}</p>
      </div>
      <FormulaireElu
        valeurs={{
          id: e.id,
          nom: e.full_name,
          mandat: e.mandate,
          fonction: e.office ?? "",
          college: e.college ?? "",
          syndicat: e.union_name ?? "",
          poste: e.job_title ?? "",
          email: e.email ?? "",
          telephone: e.phone ?? "",
          photoUrl: e.photoUrl,
          aUnePhoto: e.photo_path !== null,
        }}
      />
      <SuppressionElu id={e.id} nom={e.full_name} />
    </>
  );
}
