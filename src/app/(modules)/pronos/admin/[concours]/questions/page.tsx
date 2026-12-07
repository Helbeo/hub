// /pronos/admin/[concours]/questions (P5b) : questions d'un concours, pour ses admins.
// Ajouter une question libre ou « Qui se qualifie ? », ajouter les matchs arrivés au
// catalogue, modifier (question libre ouverte et non révélée), donner la bonne réponse
// (question libre verrouillée ; une seconde fois = correction), annuler, rétablir
// (brouillon), supprimer (sans pronostic). Mêmes règles que les fonctions de P3.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { annulerQuestion, revenirScoreEditeur, supprimerQuestion, synchroniserMatchs } from "@/app/(modules)/pronos/admin/actions";
import { classeBoutonSecondaire, classeSection, classeTitre } from "@/components/ecran-cse";
import { PastilleStatut } from "@/components/pronos-admin/pastille";
import {
  BoutonAction,
  BoutonConfirme,
  FormulaireModifQuestion,
  FormulaireQualif,
  FormulaireMatch,
  FormulaireQuestion,
  FormulaireReponse,
  FormulaireScoreMatch,
} from "@/components/pronos-admin/questions";
import { exigerModule } from "@/lib/modules";
import { lireQuestions } from "@/lib/pronos";
import { exigerAdminPronos, lireConcoursAdminUn, lireNombresPronos } from "@/lib/pronos-admin";
import { LIBELLE_TYPE, actionsQuestion, clotureModifiable, isoVersParis, scoreMatchModifiable } from "@/lib/pronos-admin-regles";
import { bonneReponse, dateCoupEnvoi, equipesMatchPerso, nomEquipe, scoreOfficiel, instantVerrouillage, intitule, revelee, trierQuestions, type QuestionLue } from "@/lib/pronos-regles";
import { cn } from "@/lib/utils";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageQuestionsAdmin({ params }: PageProps<"/pronos/admin/[concours]/questions">) {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu params={params} />
    </Suspense>
  );
}

type Q = QuestionLue & { contest_id: string };

async function Contenu({ params }: { params: Promise<{ concours: string }> }) {
  const session = exigerAdminPronos(await exigerModule("pronos"));
  const { concours: id } = await params;
  if (!UUID.test(id)) notFound();
  const c = await lireConcoursAdminUn(session, id);
  if (!c) notFound();
  const [questions, nombres] = await Promise.all([lireQuestions(session, [id]), lireNombresPronos(id)]);
  const maintenant = new Date();
  const termine = c.status === "termine";

  const triees = trierQuestions(questions);
  const qualifs = new Set(questions.map((q) => q.about_match_id).filter(Boolean));
  // « Qui se qualifie ? » possible : match à élimination directe, affiche connue, pas commencé, pas déjà posée.
  const candidats = triees.filter(
    (q) =>
      q.match_id &&
      q.match?.stage?.knockout &&
      q.match.home &&
      q.match.away &&
      q.match.status === "prevu" &&
      new Date(q.match.kickoff_at).getTime() > maintenant.getTime() &&
      !qualifs.has(q.match_id),
  );
  const actions = (q: Q) => actionsQuestion(
    { match_id: q.match_id ?? null, about_match_id: q.about_match_id ?? null, status: q.status, locks_at: instantVerrouillage(q) },
    { revelee: revelee(q, maintenant), pronos: nombres.get(q.id) ?? 0, statutConcours: c.status, maintenant },
  );
  const aResoudre = triees.filter((q) => actions(q).resoudre && q.status !== "resolue");
  const scoreModifiable = (q: Q) =>
    scoreMatchModifiable({ match_id: q.match_id ?? null, status: q.status, coup_envoi: q.match?.kickoff_at ?? null }, c.status, maintenant);
  const scoresASaisir = triees.filter((q) => scoreModifiable(q) && !scoreOfficiel(q) && q.match?.status !== "annule");

  return (
    <section className="flex flex-col gap-8" data-testid="admin-questions">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className={classeTitre}>Questions</h1>
          <PastilleStatut statut={c.status} />
        </div>
        <p className="text-sm text-kl-text-2">{c.title}</p>
      </div>

      {aResoudre.length > 0 ? (
        <p className="rounded-kl-control border border-kl-accent px-3 py-2 text-sm" data-testid="a-resoudre">
          {aResoudre.length} question{aResoudre.length > 1 ? "s" : ""} attend{aResoudre.length > 1 ? "ent" : ""} sa bonne réponse.
        </p>
      ) : null}

      {scoresASaisir.length > 0 ? (
        <p className="rounded-kl-control border border-kl-accent px-3 py-2 text-sm" data-testid="scores-a-saisir">
          {scoresASaisir.length} match{scoresASaisir.length > 1 ? "s" : ""} attend{scoresASaisir.length > 1 ? "ent" : ""} son score.
        </p>
      ) : null}

      <ul className="flex flex-col gap-3" data-testid="liste-questions">
        {triees.map((q) => {
          const a = actions(q);
          const t = instantVerrouillage(q);
          const n = nombres.get(q.id) ?? 0;
          const reponse = bonneReponse(q);
          const perso = equipesMatchPerso(q);
          const nature = q.match_id ? "Match du catalogue" : q.about_match_id ? "Qui se qualifie ?" : perso ? "Match du CSE" : LIBELLE_TYPE[q.kind];
          return (
            <li
              key={q.id}
              className={cn("flex flex-col gap-3 rounded-kl-control border border-kl-line bg-kl-surface p-4", q.status === "annulee" && "opacity-70")}
              data-testid="question-admin"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="font-medium">{intitule(q)}</p>
                  <p className="text-xs text-kl-muted">
                    {nature} · {t ? `clôture ${dateCoupEnvoi(t)}` : "date à venir"} · {q.match_id || perso ? "barème du concours" : `${q.points} pts`} · {n} prono{n > 1 ? "s" : ""}
                  </p>
                  {reponse && !q.match_id ? <p className="text-sm" data-testid="reponse-admin">Bonne réponse : <span className="font-semibold">{reponse}</span></p> : null}
                </div>
                <span className="rounded-full border border-kl-line px-2 py-0.5 text-xs text-kl-text-2" data-testid="etat-question">
                  {q.status === "annulee" ? "Annulée" : q.status === "resolue" ? "Résolue" : t && maintenant >= new Date(t) ? "Verrouillée" : "Ouverte"}
                </span>
              </div>
              {a.resoudre ? (
                <details open={q.status !== "resolue"} className="flex flex-col gap-2">
                  <summary className="cursor-pointer text-sm font-medium">{q.status === "resolue" ? "Corriger la bonne réponse" : "Bonne réponse"}</summary>
                  <div className="mt-2">
                    <FormulaireReponse question={q.id} genre={q.kind} choix={q.choix} corriger={q.status === "resolue"} equipes={perso} />
                  </div>
                </details>
              ) : null}
              {scoreModifiable(q) ? (
                <details open={!scoreOfficiel(q)} className="flex flex-col gap-2">
                  <summary className="cursor-pointer text-sm font-medium">Score du match pour votre concours</summary>
                  <div className="mt-2 flex flex-col gap-3">
                    <p className="text-xs text-kl-muted" data-testid="source-score">
                      {(() => {
                        const s = scoreOfficiel(q);
                        return !s
                          ? "Pas encore de score : saisissez-le à la fin du temps réglementaire."
                          : s.source === "cse"
                            ? `Score saisi par votre CSE : ${s.domicile} – ${s.exterieur}.`
                            : `Score de l'Éditeur : ${s.domicile} – ${s.exterieur} (vous pouvez le corriger pour votre concours).`;
                      })()}
                    </p>
                    <FormulaireScoreMatch
                      question={q.id}
                      domicile={scoreOfficiel(q)?.domicile ?? null}
                      exterieur={scoreOfficiel(q)?.exterieur ?? null}
                      nomDomicile={nomEquipe(q.match!.home, q.match!.home_label)}
                      nomExterieur={nomEquipe(q.match!.away, q.match!.away_label)}
                    />
                    {scoreOfficiel(q)?.source === "cse" ? (
                      <BoutonAction libelle="Revenir au score de l'Éditeur" action={revenirScoreEditeur.bind(null, q.id)} />
                    ) : null}
                  </div>
                </details>
              ) : null}
              {a.modifier ? (
                <details className="flex flex-col gap-2">
                  <summary className="cursor-pointer text-sm font-medium">Modifier</summary>
                  <div className="mt-2">
                    <FormulaireModifQuestion
                      question={q.id}
                      libelle={q.label ?? ""}
                      cloture={clotureModifiable({ about_match_id: q.about_match_id ?? null }) && q.locks_at ? isoVersParis(q.locks_at) : null}
                      points={q.points}
                    />
                  </div>
                </details>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {a.annuler ? (
                  <BoutonConfirme
                    libelle="Annuler"
                    titre="Annuler cette question ?"
                    corps={
                      c.status === "brouillon"
                        ? "Elle ne comptera plus. Tant que le concours est en brouillon, vous pourrez la rétablir."
                        : "Elle ne comptera plus pour personne, et ne pourra pas être rétablie (le concours est ouvert)."
                    }
                    valider="Annuler la question"
                    action={annulerQuestion.bind(null, q.id, true)}
                  />
                ) : null}
                {a.retablir ? <BoutonAction libelle="Rétablir" action={annulerQuestion.bind(null, q.id, false)} /> : null}
                {a.supprimer ? (
                  <BoutonConfirme
                    libelle="Supprimer"
                    titre="Supprimer cette question ?"
                    corps="Personne ne l'a encore pronostiquée : elle disparaît du concours."
                    valider="Supprimer"
                    action={supprimerQuestion.bind(null, q.id)}
                  />
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      {termine ? null : (
        <div className="flex flex-col gap-3">
          <h2 className={classeSection}>Ajouter un match</h2>
          <p className="text-sm text-kl-text-2">
            Vos propres rencontres (tournoi interne, match hors catalogue) : pronostic du score, points selon le barème du concours ;
            vous saisissez le score final ici.
          </p>
          <FormulaireMatch concours={c.id} />
        </div>
      )}

      {termine ? null : (
        <div className="flex flex-col gap-3">
          <h2 className={classeSection}>Ajouter une question</h2>
          <FormulaireQuestion concours={c.id} />
        </div>
      )}

      {!termine && c.kind === "evenement" ? (
        <div className="flex flex-col gap-3">
          <h2 className={classeSection}>« Qui se qualifie ? »</h2>
          {candidats.length === 0 ? (
            <p className="text-sm text-kl-muted">Aucun match à élimination directe à venir dont l&apos;affiche est connue.</p>
          ) : (
            <FormulaireQualif
              concours={c.id}
              matchs={candidats.map((q) => ({ id: q.match_id!, libelle: `${intitule(q)} · ${dateCoupEnvoi(q.match!.kickoff_at)}` }))}
            />
          )}
          <h2 className={cn(classeSection, "mt-4")}>Nouveaux matchs</h2>
          <p className="text-sm text-kl-text-2">Ajoute au concours les matchs arrivés au catalogue depuis sa création (jamais ceux que vous avez annulés).</p>
          <BoutonAction libelle="Ajouter les nouveaux matchs" principal action={synchroniserMatchs.bind(null, c.id)} />
        </div>
      ) : null}

      <Link href={`/pronos/admin/${c.id}`} className={classeBoutonSecondaire}>Retour au concours</Link>
    </section>
  );
}
