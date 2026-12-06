// /pronos/[concours] (P4a) : un concours du CSE. Questions à pronostiquer (saisie
// ouverte), puis questions closes avec le pronostic de l'utilisateur et ses points.
// Au premier pronostic (ou après une nouvelle version du règlement), la fenêtre
// « Je participe » demande d'accepter le règlement (saisie-prono.tsx).
// Concours inconnu, d'un autre CSE ou en brouillon → introuvable.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Message, classeBoutonSecondaire, classeSection, classeTitre } from "@/components/ecran-cse";
import { SaisieProno } from "@/components/pronos/saisie-prono";
import { exigerModule } from "@/lib/modules";
import { lireAcceptation, lireParticipations, lirePronos, lireQuestions, lireReglement, lireUnConcours } from "@/lib/pronos";
import {
  dateCoupEnvoi,
  drapeau,
  etatSaisie,
  instantVerrouillage,
  intitule,
  resumeProno,
  trierQuestions,
  type QuestionLue,
} from "@/lib/pronos-regles";

export default function PageConcours({ params }: PageProps<"/pronos/[concours]">) {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu params={params} />
    </Suspense>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const pts = (n: number) => `${n} pt${n > 1 ? "s" : ""}`;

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
  const [pronos, accepte] = await Promise.all([
    lirePronos(session, participation ? [participation.id] : []),
    lireAcceptation(session, participation?.id ?? null),
  ]);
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
                <EnTete q={q} />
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

      {closes.length > 0 ? (
        <div className="flex flex-col gap-3" data-testid="closes">
          <h2 className={classeSection}>Pronostics clos</h2>
          <ul className="flex flex-col divide-y divide-kl-line rounded-kl-control bg-kl-surface-2">
            {closes.map((q) => {
              const p = pronoDe(q);
              const etat = etatSaisie(q, maintenant);
              return (
                <li key={q.id} className="flex flex-col gap-1 p-4" data-testid="question-close">
                  <EnTete q={q} />
                  <p className="text-sm text-kl-text-2">
                    Mon prono : <span className="font-semibold text-kl-text">{p ? resumeProno(q, p) : "aucun"}</span>
                    {p?.is_default ? " (1-1 par défaut)" : ""}
                    {p?.points != null ? <span className="font-semibold text-kl-accent-text"> · {pts(p.points)}</span> : null}
                  </p>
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
  if (!q.match) return null;
  const e = q.match[cote];
  return e?.name ?? q.match[cote === "home" ? "home_label" : "away_label"];
}

function EnTete({ q }: { q: QuestionLue }) {
  const verrouillage = instantVerrouillage(q);
  const m = q.match;
  return (
    <div className="flex flex-col gap-0.5">
      <p className="font-medium">
        {m ? (
          <>
            {drapeau(m.home?.flag)} {intitule(q)} {drapeau(m.away?.flag)}
          </>
        ) : (
          intitule(q)
        )}
      </p>
      <p className="text-xs text-kl-muted">
        {m?.stage ? `${m.stage.name} · ` : ""}
        {m?.status === "termine" && m.home_score !== null ? `Score final : ${m.home_score} – ${m.away_score} · ` : ""}
        {verrouillage ? `${m ? "Coup d'envoi" : "Clôture"} : ${dateCoupEnvoi(verrouillage)}` : ""}
        {!m ? ` · ${pts(q.points)}` : ""}
      </p>
    </div>
  );
}
