// /admin/evenements/[id] (migration 20) : modifier un événement du CSE, voir ses inscrits,
// le supprimer (avec confirmation). Événement inconnu, d'un autre CSE ou identifiant mal
// formé → introuvable. Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireEvenement, SuppressionEvenement } from "@/components/admin/evenements-admin";
import { classeSection, classeTitre } from "@/components/ecran-cse";
import { exigerAdmin } from "@/lib/espace-admin";
import { evenementAvecInscrits } from "@/lib/evenements";
import { dateEvenement, dateHeureParis, phraseInscrits } from "@/lib/evenements-regles";
import { aujourdhuiParis, dateCourte } from "@/lib/invitations";
import { Squelette } from "@/components/squelette";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageEvenement({ params }: PageProps<"/admin/evenements/[id]">) {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu params={params} />
    </Suspense>
  );
}

async function Contenu({ params }: { params: Promise<{ id: string }> }) {
  const session = await exigerAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const lu = await evenementAvecInscrits(session, id);
  if (!lu) notFound();
  const { evenement: e, inscrits } = lu;
  const { date, heure } = dateHeureParis(e.starts_at);

  return (
    <>
      <Link href="/admin/evenements" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Tous les événements</Link>
      <div className="flex flex-col gap-1">
        <h1 className={classeTitre}>{e.title}</h1>
        <p className="text-sm text-kl-text-2">{dateEvenement(e.starts_at)} · {e.location}</p>
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="titre-inscrits">
        <h2 id="titre-inscrits" className={classeSection}>
          Inscrits <span className="text-base font-medium text-kl-muted" data-testid="nombre-inscrits">({phraseInscrits(inscrits.length)})</span>
        </h2>
        {!e.registrations_open && inscrits.length === 0 ? (
          <p className="rounded-kl-panel bg-kl-surface p-4 text-sm text-kl-text-2">
            Les inscriptions sont fermées. Cochez « Ouvrir les inscriptions » ci-dessous pour que les salariés puissent s&apos;inscrire depuis
            l&apos;accueil.
          </p>
        ) : inscrits.length === 0 ? (
          <p className="rounded-kl-panel bg-kl-surface p-4 text-sm text-kl-text-2">Personne ne s&apos;est encore inscrit.</p>
        ) : (
          <ol className="flex flex-col divide-y divide-kl-line rounded-kl-panel bg-kl-surface" data-testid="inscrits">
            {inscrits.map((i, n) => (
              <li key={`${i.nom}-${i.inscritLe}`} className="flex items-center justify-between gap-3 px-4 py-3" data-testid="inscrit">
                <span className="flex items-center gap-3">
                  <span className="w-6 text-right text-[13px] text-kl-muted tabular-nums">{n + 1}.</span>
                  <span className="font-medium">{i.nom}</span>
                </span>
                <span className="text-[13px] text-kl-muted">inscrit le {dateCourte(i.inscritLe)}</span>
              </li>
            ))}
          </ol>
        )}
        {!e.registrations_open && inscrits.length > 0 ? (
          <p className="text-sm text-kl-text-2">Les inscriptions sont fermées : la liste ne bouge plus.</p>
        ) : null}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="titre-modifier">
        <h2 id="titre-modifier" className={classeSection}>Modifier</h2>
        <FormulaireEvenement
          key={`${e.id}-${e.starts_at}-${e.image_path ?? ""}-${e.registrations_open}`}
          minDate={aujourdhuiParis(new Date())}
          valeurs={{
            id: e.id,
            titre: e.title,
            date,
            heure,
            lieu: e.location,
            description: e.description ?? "",
            inscriptions: e.registrations_open,
            imageUrl: e.imageUrl,
            aUneImage: e.image_path !== null,
          }}
        />
      </section>

      <SuppressionEvenement id={e.id} titre={e.title} inscrits={inscrits.length} />
    </>
  );
}
