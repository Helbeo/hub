// /pronos/[concours] (P4a, P4b) : un concours du CSE. Questions à pronostiquer (saisie
// ouverte), extrait du classement, puis questions closes avec le pronostic de
// l'utilisateur, ses points et, une fois révélées, le lien vers les pronos des autres.
// Puis « Mes ligues » (P8) : les mini-ligues dont l'utilisateur est membre.
// Au premier pronostic (ou après une nouvelle version du règlement), la fenêtre
// « Je participe » demande d'accepter le règlement (saisie-prono.tsx).
// Concours inconnu, d'un autre CSE ou en brouillon → introuvable.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Message, classeBoutonSecondaire, classeSection, classeTitre } from "@/components/ecran-cse";
import { EnTeteQuestion, pts } from "@/components/pronos/en-tete-question";
import { TableauClassement, heureMiseAJour, type LigneAffichee } from "@/components/pronos/tableau-classement";
import { SaisieProno } from "@/components/pronos/saisie-prono";
import { exigerModule } from "@/lib/modules";
import { lireMesLigues } from "@/lib/pronos-ligues";
import {
  lireAcceptation,
  lireClassement,
  lireNoms,
  lireParticipants,
  lireParticipations,
  lirePronos,
  lireQuestions,
  lireReglement,
  lireUnConcours,
} from "@/lib/pronos";
import { equipesMatchPerso, etatSaisie, nomParticipant, resumeProno, revelee, trierQuestions, type QuestionLue } from "@/lib/pronos-regles";

export default function PageConcours({ params }: PageProps<"/pronos/[concours]">) {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu params={params} />
    </Suspense>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Contenu({ params }: { params: Promise<{ concours: string }> }) {
  const session = await exigerModule("pronos");
  const { concours: id } = await params;
  if (!UUID.test(id)) notFound();
  const concours = await lireUnConcours(session, id);
  if (!concours) notFound();

  const [questions, participations, reglement] = await Promise.all([
    lireQuestions(session, [id]),
    lireParticipations(session, [id]),
    lireReglement(session, id),
  ]);
  const participation = participations[0] ?? null;
  const [pronos, accepte, classement, participants, ligues] = await Promise.all([
    lirePronos(session, participation ? [participation.id] : []),
    lireAcceptation(session, participation?.id ?? null),
    lireClassement(session, id),
    lireParticipants(session, id),
    lireMesLigues(session, participation?.id ?? null),
  ]);
  // Classement : les 5 premiers, plus la ligne de l'utilisateur s'il est plus loin.
  const tete = classement.slice(0, 5);
  const maLigne = participation ? classement.find((l) => l.participant_id === participation.id) : undefined;
  const extrait = maLigne && !tete.includes(maLigne) ? [...tete, maLigne] : tete;
  const compteDe = new Map(participants.map((p) => [p.id, p.user_id]));
  const noms = await lireNoms(session, extrait.map((l) => compteDe.get(l.participant_id) ?? null));
  const lignes: LigneAffichee[] = extrait.map((l) => ({
    participantId: l.participant_id,
    rang: l.rank,
    nom: nomParticipant(noms, compteDe.get(l.participant_id) ?? null),
    points: l.points,
    exacts: l.exact_count,
    bons: l.outcome_count,
    moi: l.participant_id === participation?.id,
  }));
  const miseAJour = heureMiseAJour(classement.map((l) => l.computed_at));
  const maintenant = new Date();
  const pronoDe = (q: QuestionLue) => pronos.find((p) => p.question_id === q.id) ?? null;

  const visibles = trierQuestions(questions.filter((q) => q.status !== "annulee"));
  const ouvertes = concours.status === "ouvert" ? visibles.filter((q) => etatSaisie(q, maintenant).ouverte) : [];
  const closes = visibles.filter((q) => !ouvertes.includes(q)).reverse();
  const exclu = participation?.excluded_at != null;
  // Règlement à accepter avant le prochain pronostic : jamais accepté, ou nouvelle version.
  const aAccepter = reglement && accepte !== reglement.version ? reglement : null;

  return (
    <section className="flex flex-col gap-6" data-testid="concours-page">
      <div className="flex flex-col gap-2">
        <h1 className={classeTitre}>{concours.title}</h1>
        <p className="text-sm text-kl-text-2" data-testid="bareme">
          Score exact : {pts(concours.points_exact)} · Bon résultat : {pts(concours.points_outcome)}
          {concours.points_goal_diff > 0 ? ` · Bon écart (victoire) : +${pts(concours.points_goal_diff)}` : ""}
        </p>
        {concours.status === "termine" ? <Message>Ce concours est terminé.</Message> : null}
        {exclu ? <Message type="erreur">Votre participation est suspendue par l&apos;organisateur.</Message> : null}
        {reglement ? (
          <details className="rounded-kl-control bg-kl-surface-2 px-3 py-2 text-sm">
            <summary className="cursor-pointer font-medium">Règlement (version {reglement.version})</summary>
            <div className="mt-2 max-h-64 overflow-y-auto whitespace-pre-line text-kl-text-2">{reglement.body}</div>
          </details>
        ) : null}
      </div>

      {concours.status === "ouvert" ? (
        <div className="flex flex-col gap-3" data-testid="ouvertes">
          <h2 className={classeSection}>À pronostiquer</h2>
          {ouvertes.length === 0 ? <p className="text-sm text-muted-foreground">Rien à pronostiquer pour le moment.</p> : null}
          <ul className="flex flex-col gap-3">
            {ouvertes.map((q) => (
              <li key={q.id} id={`q-${q.id}`} className="flex flex-col gap-3 rounded-kl-control bg-kl-surface-2 p-4" data-testid="question">
                <EnTeteQuestion q={q} />
                {exclu ? null : (
                  <SaisieProno
                    question={{ id: q.id, kind: q.kind, choix: q.choix, domicile: equipeCourte(q, "home"), exterieur: equipeCourte(q, "away") }}
                    prono={pronoDe(q)}
                    reglement={reglement}
                    aAccepter={aAccepter?.version ?? null}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-col gap-3" data-testid="bloc-classement">
        <h2 className={classeSection}>Classement</h2>
        {lignes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Le classement apparaîtra après les premiers matchs comptés.</p>
        ) : (
          <>
            <div className="rounded-kl-control bg-kl-surface-2/60">
              <TableauClassement concours={id} lignes={lignes} />
            </div>
            <p className="text-xs text-kl-muted">
              {classement.length} participant{classement.length > 1 ? "s" : ""}
              {miseAJour ? ` · mis à jour le ${miseAJour}` : ""}
            </p>
          </>
        )}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {classement.length > 0 ? (
            <Link href={`/pronos/${id}/classement`} className={classeBoutonSecondaire}>Classement complet</Link>
          ) : null}
          {participation ? (
            <Link href={`/pronos/${id}/participant/${participation.id}`} className={classeBoutonSecondaire}>Mes points</Link>
          ) : null}
        </div>
      </div>

      {ligues.length > 0 ? (
        <div className="flex flex-col gap-3" data-testid="mes-ligues">
          <h2 className={classeSection}>Mes ligues</h2>
          <ul className="flex flex-col divide-y divide-kl-line rounded-kl-control bg-kl-surface-2">
            {ligues.map((l) => (
              <li key={l.id}>
                <Link href={`/pronos/${id}/ligue/${l.id}`} className="flex items-center justify-between gap-3 p-4 font-medium hover:underline">
                  {l.name}
                  <span aria-hidden className="text-kl-muted">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {closes.length > 0 ? (
        <div className="flex flex-col gap-3" data-testid="closes">
          <h2 className={classeSection}>Pronostics clos</h2>
          <ul className="flex flex-col divide-y divide-kl-line rounded-kl-control bg-kl-surface-2">
            {closes.map((q) => {
              const p = pronoDe(q);
              const etat = etatSaisie(q, maintenant);
              return (
                <li key={q.id} className="flex flex-col gap-1 p-4" data-testid="question-close">
                  <EnTeteQuestion q={q} />
                  <p className="text-sm text-kl-text-2">
                    Mon prono : <span className="font-semibold text-kl-text">{p ? resumeProno(q, p) : "aucun"}</span>
                    {p?.is_default ? " (1-1 par défaut)" : ""}
                    {p?.points != null ? <span className="font-semibold text-kl-accent-text"> · {pts(p.points)}</span> : null}
                  </p>
                  {revelee(q, maintenant) ? (
                    <Link
                      href={`/pronos/${id}/question/${q.id}`}
                      className="self-start text-sm font-medium text-kl-accent-text underline-offset-4 hover:underline"
                    >
                      Voir les pronos des autres
                    </Link>
                  ) : null}
                  {!etat.ouverte && etat.raison === "reportee" ? <p className="text-xs text-kl-muted">Match reporté : en attente d&apos;une nouvelle date.</p> : null}
                  {!etat.ouverte && etat.raison === "affiche" ? <p className="text-xs text-kl-muted">Affiche pas encore connue.</p> : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <Link href="/pronos" className={classeBoutonSecondaire}>Tous les concours</Link>
    </section>
  );
}

function equipeCourte(q: QuestionLue, cote: "home" | "away"): string | null {
  const perso = equipesMatchPerso(q);
  if (perso) return perso[cote === "home" ? 0 : 1];
  if (!q.match) return null;
  const e = q.match[cote];
  return e?.name ?? q.match[cote === "home" ? "home_label" : "away_label"];
}
