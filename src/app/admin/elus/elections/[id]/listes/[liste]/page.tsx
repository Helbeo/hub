// /admin/elus/elections/[id]/listes/[liste] (migration 32) : modifier une liste de candidats
// (nom, collège, candidats, profession de foi), la supprimer (avec confirmation). Liste ou
// élection inconnue, d'un autre CSE, identifiant mal formé ou rubrique non activée →
// introuvable. Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireListe, SuppressionListe } from "@/components/admin/elections-admin";
import { classeTitre } from "@/components/ecran-cse";
import { electionDuCse, rubriqueActive } from "@/lib/elus";
import { ecrireCandidats } from "@/lib/elections-regles";
import { exigerAdmin } from "@/lib/espace-admin";
import { Squelette } from "@/components/squelette";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageListe({ params }: PageProps<"/admin/elus/elections/[id]/listes/[liste]">) {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu params={params} />
    </Suspense>
  );
}

async function Contenu({ params }: { params: Promise<{ id: string; liste: string }> }) {
  const session = await exigerAdmin();
  if (!(await rubriqueActive())) notFound();
  const { id, liste } = await params;
  if (!UUID.test(id) || !UUID.test(liste)) notFound();
  const e = await electionDuCse(session, id);
  const l = e?.listes.find((x) => x.id === liste);
  if (!e || !l) notFound();
  return (
    <>
      <Link href={`/admin/elus/elections/${e.id}`} className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← {e.title}</Link>
      <h1 className={classeTitre}>{l.name}</h1>
      <FormulaireListe
        electionId={e.id}
        valeurs={{
          id: l.id,
          nom: l.name,
          college: l.college ?? "",
          titulaires: ecrireCandidats(l.candidats, "titulaire"),
          suppleants: ecrireCandidats(l.candidats, "suppleant"),
          professionDeFoiUrl: l.professionDeFoiUrl,
          aUneProfessionDeFoi: l.manifesto_path !== null,
        }}
      />
      <SuppressionListe id={l.id} nom={l.name} />
    </>
  );
}
