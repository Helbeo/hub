// /pronos/[concours]/question/[question] (P4b) : pronos des autres sur une question,
// une fois révélée (coup d'envoi d'un match en cours ou terminé, clôture passée,
// question résolue). Avant : un message, et rien d'autre (la RLS de pronos.predictions
// ne renverrait de toute façon que le pronostic de l'utilisateur).
// Décision de Lucas (06/12/2026) : nominatif. Répartition des réponses, puis la liste
// nom → prono → points. Exclus et anciens membres (anonymisés) n'y figurent pas.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Message, classeBoutonSecondaire, classeSection, classeTitre } from "@/components/ecran-cse";
import { EnTeteQuestion, pts } from "@/components/pronos/en-tete-question";
import { exigerModule } from "@/lib/modules";
import { lireNoms, lireParticipants, lireParticipations, lirePronosQuestion, lireQuestions, lireUnConcours } from "@/lib/pronos";
import { bonneReponse, nomParticipant, repartition, resumeProno, revelee } from "@/lib/pronos-regles";
import { cn } from "@/lib/utils";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageQuestion({ params }: PageProps<"/pronos/[concours]/question/[question]">) {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu params={params} />
    </Suspense>
  );
}

async function Contenu({ params }: { params: Promise<{ concours: string; question: string }> }) {
  const session = await exigerModule("pronos");
  const { concours: id, question: qid } = await params;
  if (!UUID.test(id) || !UUID.test(qid)) notFound();
  const concours = await lireUnConcours(session, id);
  if (!concours) notFound();
  const q = (await lireQuestions(session, [id])).find((x) => x.id === qid);
  if (!q || q.status === "annulee") notFound();

  const retour = <Link href={`/pronos/${id}`} className={classeBoutonSecondaire}>Retour au concours</Link>;
  const enTete = (
    <div className="flex flex-col gap-2">
      <h1 className={classeTitre}>Les pronos</h1>
      <p className="text-sm text-kl-text-2">{concours.title}</p>
      <div className="rounded-kl-control bg-kl-surface-2 p-4">
        <EnTeteQuestion q={q} />
      </div>
    </div>
  );

  if (!revelee(q, new Date())) {
    return (
      <section className="flex flex-col gap-6" data-testid="page-question">
        {enTete}
        <Message>Les pronos des autres seront visibles au coup d&apos;envoi.</Message>
        {retour}
      </section>
    );
  }

  const [pronos, participants, participations] = await Promise.all([
    lirePronosQuestion(session, qid),
    lireParticipants(session, id),
    lireParticipations(session, [id]),
  ]);
  const moi = participations[0]?.id;
  // Seuls les participants actifs : ni exclus, ni anonymisés (départ du CSE).
  const actifs = new Map(participants.filter((p) => p.user_id !== null && p.excluded_at === null).map((p) => [p.id, p.user_id]));
  const visibles = pronos.filter((p) => actifs.has(p.participant_id));
  const noms = await lireNoms(session, [...actifs.values()]);
  const lignes = visibles
    .map((p) => ({ p, nom: nomParticipant(noms, actifs.get(p.participant_id) ?? null), moi: p.participant_id === moi }))
    .sort((a, b) => (b.p.points ?? -1) - (a.p.points ?? -1) || a.nom.localeCompare(b.nom, "fr"));
  const reponses = repartition(q, visibles);
  const officielle = bonneReponse(q);

  return (
    <section className="flex flex-col gap-6" data-testid="page-question">
      {enTete}
      {officielle && !q.match ? <p className="text-sm" data-testid="bonne-reponse">Bonne réponse : <span className="font-semibold">{officielle}</span></p> : null}

      {visibles.length === 0 ? (
        <p className="text-sm text-muted-foreground">Personne n&apos;a pronostiqué cette question.</p>
      ) : (
        <>
          <div className="flex flex-col gap-3" data-testid="repartition">
            <h2 className={classeSection}>Répartition</h2>
            <ul className="flex flex-col gap-1.5">
              {reponses.map((r) => (
                <li key={r.reponse} className="flex items-center gap-3 text-sm">
                  <span className={cn("w-24 shrink-0 truncate font-medium", r.reponse === officielle && "text-kl-accent-text")}>{r.reponse}</span>
                  <span className="h-2 rounded-full bg-kl-accent" style={{ width: `${Math.max(4, (r.nombre / visibles.length) * 100)}%` }} aria-hidden />
                  <span className="shrink-0 text-kl-text-2 tabular-nums">{r.nombre}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col gap-3">
            <h2 className={classeSection}>Par participant</h2>
            <ul className="flex flex-col divide-y divide-kl-line rounded-kl-control bg-kl-surface-2" data-testid="pronos-autres">
              {lignes.map(({ p, nom, moi: estMoi }) => (
                <li key={p.participant_id} className={cn("flex items-center justify-between gap-3 px-3 py-2.5 text-sm", estMoi && "font-semibold")}>
                  <Link href={`/pronos/${id}/participant/${p.participant_id}`} className="min-w-0 truncate underline-offset-4 hover:underline">
                    {nom}
                    {estMoi ? " (moi)" : ""}
                  </Link>
                  <span className="flex shrink-0 items-center gap-3 tabular-nums">
                    <span>
                      {resumeProno(q, p)}
                      {p.is_default ? " (défaut)" : ""}
                    </span>
                    <span className="w-14 text-right text-kl-accent-text">{p.points != null ? pts(p.points) : "—"}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
      {retour}
    </section>
  );
}
