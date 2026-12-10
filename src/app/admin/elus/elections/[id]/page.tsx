// /admin/elus/elections/[id] (migration 32) : modifier une élection du CSE, voir et ajouter
// ses listes de candidats, la supprimer (avec confirmation). Élection inconnue, d'un autre
// CSE, identifiant mal formé ou rubrique non activée → introuvable.
// Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Plus } from "lucide-react";
import { FormulaireElection, SuppressionElection } from "@/components/admin/elections-admin";
import { classePetitBouton } from "@/components/admin/commun";
import { classeSection, classeTitre } from "@/components/ecran-cse";
import { electionDuCse, rubriqueActive } from "@/lib/elus";
import { exigerAdmin } from "@/lib/espace-admin";
import { Squelette } from "@/components/squelette";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageElection({ params }: PageProps<"/admin/elus/elections/[id]">) {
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
      <Link href="/admin/elus" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Élus et élections</Link>
      <h1 className={classeTitre}>{e.title}</h1>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={classeSection}>Listes de candidats</h2>
          <Link href={`/admin/elus/elections/${e.id}/listes/nouvelle`} className={classePetitBouton}>
            <Plus aria-hidden className="size-4" />
            Nouvelle liste
          </Link>
        </div>
        {e.listes.length === 0 ? (
          <p className="rounded-kl-panel bg-kl-surface p-4 text-sm text-kl-text-2">Aucune liste pour le moment.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-kl-line rounded-kl-panel bg-kl-surface">
            {e.listes.map((l) => (
              <li key={l.id}>
                <Link
                  href={`/admin/elus/elections/${e.id}/listes/${l.id}`}
                  className="flex items-center gap-4 p-4 outline-none hover:bg-kl-surface-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-kl-focus"
                  data-testid="liste-admin"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate font-medium">{l.name}</span>
                    <span className="text-[13px] text-kl-muted">
                      {[
                        l.college ? `Collège ${l.college}` : null,
                        `${l.candidats.length} candidat${l.candidats.length > 1 ? "s" : ""}`,
                        l.manifesto_path ? "profession de foi" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-kl-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={classeSection}>Dates et modalités</h2>
        <FormulaireElection
          valeurs={{
            id: e.id,
            titre: e.title,
            premierTour: e.first_round,
            secondTour: e.second_round ?? "",
            modalites: e.description ?? "",
            lien: e.url ?? "",
          }}
        />
      </section>
      <SuppressionElection id={e.id} titre={e.title} />
    </>
  );
}
