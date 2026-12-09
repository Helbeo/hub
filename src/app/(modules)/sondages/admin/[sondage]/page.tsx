// /sondages/admin/[sondage] (migration 28) : un sondage du CSE pour ses admins : résultats
// (toujours visibles pour l'admin, sans jamais savoir qui a voté quoi), clôture ou
// réouverture, modification, suppression avec confirmation.
// Garde du module puis rôle admin ; lecture par get_polls (sondage d'un autre CSE ou
// identifiant inconnu → « introuvable »).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock, Users } from "lucide-react";
import { Resultats } from "@/components/sondages/resultats";
import { BoutonCloture, FormulaireSondage, SuppressionSondage } from "@/components/sondages/sondages-admin";
import { classeSection, classeTitre } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";
import { exigerAdminSondages, lireUnSondage } from "@/lib/sondages";
import { LIBELLES_RESULTATS, dernierJour, jourParis, phraseEtat, phraseVotants } from "@/lib/sondages-regles";
import { Squelette } from "@/components/squelette";

export default function PageSondageAdmin({ params }: PageProps<"/sondages/admin/[sondage]">) {
  return (
    <Suspense fallback={<Squelette forme="formulaire" />}>
      <Contenu params={params} />
    </Suspense>
  );
}

async function Contenu({ params }: { params: PageProps<"/sondages/admin/[sondage]">["params"] }) {
  exigerAdminSondages(await exigerModule("sondages"));
  const { sondage: id } = await params;
  const s = await lireUnSondage(id);
  if (!s) notFound();

  return (
    <>
      <Link href="/sondages/admin" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Tous les sondages</Link>
      <div className="flex flex-col gap-2">
        <h1 className={classeTitre}>{s.question}</h1>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-kl-text-2">
          <span className="inline-flex items-center gap-1 font-medium" data-testid="etat-sondage">
            {s.open ? null : <Lock aria-hidden className="size-3.5" />}
            {phraseEtat(s)}
          </span>
          <span className="inline-flex items-center gap-1" data-testid="votants">
            <Users aria-hidden className="size-3.5" />
            {phraseVotants(s.voters)}
          </span>
          <span>{LIBELLES_RESULTATS[s.results_visibility]}</span>
        </p>
      </div>

      <section className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5">
        <h2 className={classeSection}>Résultats</h2>
        {s.description ? <p className="text-sm whitespace-pre-line text-kl-text-2">{s.description}</p> : null}
        <Resultats options={s.options} votants={s.voters} />
        <BoutonCloture id={s.id} ouvert={s.open} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={classeSection}>Modifier</h2>
        <FormulaireSondage
          minDate={jourParis(new Date())}
          valeurs={{
            id: s.id,
            question: s.question,
            description: s.description ?? "",
            choix: s.options.map((o) => o.label),
            multiple: s.multiple,
            resultats: s.results_visibility,
            finLe: dernierJour(s.closes_at) ?? "",
            verrouille: s.voters > 0,
          }}
        />
      </section>

      <SuppressionSondage id={s.id} question={s.question} votants={s.voters} />
    </>
  );
}
