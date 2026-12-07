// /pronos/[concours]/participant/[participant] (P4b) : fiche d'un participant, qui sert
// aussi d'historique de ses propres points. Rang et points (classement en cache), puis
// ses pronostics sur les questions révélées, avec les points match par match et le
// total cumulé. Pas de courbe de rang : il faudrait garder chaque classement (décision
// de Lucas, 06/12/2026). Les pronos pas encore révélés d'un autre ne sont jamais lus
// (RLS) ; ceux de l'utilisateur restent sur la page du concours.
// Participant inconnu, d'un autre concours, exclu ou ancien membre → introuvable
// (sauf sa propre fiche, même exclu).
// Sur ordinateur (P9) : historique à gauche ; à droite, le résumé et le détail (bons
// résultats, pronos comptés, part des pronos qui rapportent, meilleur coup).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Message, classeBoutonSecondaire, classeSection, classeTitre } from "@/components/ecran-cse";
import { EnTeteQuestion, pts } from "@/components/pronos/en-tete-question";
import { exigerModule } from "@/lib/modules";
import {
  lireClassement,
  lireNoms,
  lireParticipants,
  lireParticipations,
  lirePronosParticipant,
  lireQuestions,
  lireUnConcours,
} from "@/lib/pronos";
import { historique, nomParticipant, rangCourt, resumeProno } from "@/lib/pronos-regles";
import { Chiffres, Colonnes, Encart, EnTetePage, Lateral, Principal } from "@/components/pronos/mise-en-page";
import { Squelette } from "@/components/squelette";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageParticipant({ params }: PageProps<"/pronos/[concours]/participant/[participant]">) {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu params={params} />
    </Suspense>
  );
}

async function Contenu({ params }: { params: Promise<{ concours: string; participant: string }> }) {
  const session = await exigerModule("pronos");
  const { concours: id, participant: pid } = await params;
  if (!UUID.test(id) || !UUID.test(pid)) notFound();
  const concours = await lireUnConcours(session, id);
  if (!concours) notFound();

  const [participants, participations] = await Promise.all([lireParticipants(session, id), lireParticipations(session, [id])]);
  const fiche = participants.find((p) => p.id === pid);
  const moi = participations[0]?.id === pid;
  if (!fiche || (!moi && (fiche.user_id === null || fiche.excluded_at !== null))) notFound();

  const [classement, questions, pronos, noms] = await Promise.all([
    lireClassement(session, id),
    lireQuestions(session, [id]),
    lirePronosParticipant(session, pid),
    lireNoms(session, [fiche.user_id]),
  ]);
  const ligne = classement.find((l) => l.participant_id === pid);
  const lignes = historique(questions, pronos, new Date()).reverse();
  const nom = nomParticipant(noms, fiche.user_id);

  // Détail sur ordinateur (P9), calculé sur l'historique révélé déjà lu.
  const comptes = lignes.filter((l) => l.prono.points != null);
  const marquants = comptes.filter((l) => (l.prono.points ?? 0) > 0).length;
  const meilleurCoup = comptes.reduce((m, l) => Math.max(m, l.prono.points ?? 0), 0);

  return (
    <Colonnes testId="page-participant">
      <EnTetePage>
        <div className="flex flex-col gap-1">
          <h1 className={classeTitre}>{moi ? "Mes points" : nom}</h1>
          <p className="text-sm text-kl-text-2">{concours.title}</p>
        </div>
        {fiche.excluded_at !== null ? (
          <div className="mt-4 lg:mt-0">
            <Message type="erreur">Votre participation est suspendue par l&apos;organisateur.</Message>
          </div>
        ) : null}
      </EnTetePage>

      <Principal>
        <div className="flex flex-col gap-3 max-lg:order-2">
          <h2 className={classeSection}>Historique</h2>
          {lignes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun prono révélé pour le moment : ils apparaissent au coup d&apos;envoi.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-kl-line rounded-kl-control bg-kl-surface-2" data-testid="historique">
              {lignes.map(({ question: q, prono: p, cumul }) => (
                <li key={q.id} className="flex items-start justify-between gap-3 p-4" data-testid="ligne-historique">
                  <div className="flex min-w-0 flex-col gap-1">
                    <EnTeteQuestion q={q} />
                    <p className="text-sm text-kl-text-2">
                      Prono : <span className="font-semibold text-kl-text">{resumeProno(q, p)}</span>
                      {p.is_default ? " (1-1 par défaut)" : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end text-sm tabular-nums">
                    <span className="font-semibold text-kl-accent-text">{p.points != null ? `+${pts(p.points)}` : "en attente"}</span>
                    <span className="text-xs text-kl-muted">Total {cumul}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Principal>

      <Lateral titre="Résumé">
        {ligne ? (
          <dl className="grid grid-cols-3 gap-2 text-center max-lg:order-1" data-testid="resume-participant">
            <div className="rounded-kl-control bg-kl-surface-2 px-2 py-3">
              <dt className="text-xs text-kl-muted">Rang</dt>
              <dd className="font-display text-xl font-bold">{rangCourt(ligne.rank)}</dd>
            </div>
            <div className="rounded-kl-control bg-kl-surface-2 px-2 py-3">
              <dt className="text-xs text-kl-muted">Points</dt>
              <dd className="font-display text-xl font-bold">{ligne.points}</dd>
            </div>
            <div className="rounded-kl-control bg-kl-surface-2 px-2 py-3">
              <dt className="text-xs text-kl-muted">Scores exacts</dt>
              <dd className="font-display text-xl font-bold">{ligne.exact_count}</dd>
            </div>
          </dl>
        ) : null}
        {comptes.length > 0 ? (
          <Encart titre="En détail" testId="detail-participant">
            <Chiffres
              items={[
                { libelle: "Bons résultats", valeur: ligne?.outcome_count ?? 0 },
                { libelle: "Pronos comptés", valeur: comptes.length },
                { libelle: "Pronos qui rapportent", valeur: `${Math.round((marquants / comptes.length) * 100)} %` },
                { libelle: "Meilleur coup", valeur: pts(meilleurCoup) },
              ]}
            />
          </Encart>
        ) : null}
        <div className="grid grid-cols-1 gap-2 max-lg:order-3 sm:grid-cols-2 lg:grid-cols-1">
          <Link href={`/pronos/${id}/classement`} className={classeBoutonSecondaire}>Classement</Link>
          <Link href={`/pronos/${id}`} className={classeBoutonSecondaire}>Retour au concours</Link>
        </div>
      </Lateral>
    </Colonnes>
  );
}
