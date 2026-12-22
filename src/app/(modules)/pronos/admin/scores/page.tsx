// /pronos/admin/scores : l'admin du CSE saisit les scores des matchs de SES concours ouverts
// (décision de Lucas, 22/12/2026 : c'est l'admin de chaque client qui gère les scores, pas le
// super-admin). Matchs commencés seulement, ceux qui attendent leur score d'abord. Un score ne
// compte que pour le concours du CSE : le catalogue et les autres CSE ne changent jamais
// (pronos.set_match_score, migration 16 ; pronos.resolve_question pour un match ajouté par le CSE).
import { Suspense } from "react";
import Link from "next/link";
import { classeBoutonSecondaire, classeSection, classeTitre } from "@/components/ecran-cse";
import { FormulaireReponse } from "@/components/pronos-admin/questions";
import { ScoreDuMatch } from "@/components/pronos-admin/score-match";
import { exigerModule } from "@/lib/modules";
import { lireQuestions } from "@/lib/pronos";
import { exigerAdminPronos, lireConcoursAdmin } from "@/lib/pronos-admin";
import { scoreAGerer } from "@/lib/pronos-admin-regles";
import { bonneReponse, dateCoupEnvoi, equipesMatchPerso, instantVerrouillage, intitule, scoreOfficiel, type QuestionLue } from "@/lib/pronos-regles";
import { cn } from "@/lib/utils";
import { Squelette } from "@/components/squelette";

export default function PageScoresAdmin() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

type Ligne = { q: QuestionLue; genre: "catalogue" | "perso"; score: string | null };

async function Contenu() {
  const session = exigerAdminPronos(await exigerModule("pronos"));
  const ouverts = (await lireConcoursAdmin(session)).filter((c) => c.status === "ouvert");
  const questions = await lireQuestions(session, ouverts.map((c) => c.id));
  const maintenant = new Date();
  const debut = (q: QuestionLue) => new Date(instantVerrouillage(q) ?? 0).getTime();

  const groupes = ouverts.map((c) => {
    const lignes = questions
      .filter((q) => q.contest_id === c.id)
      .flatMap((q): Ligne[] => {
        const genre = scoreAGerer({ ...q, match_id: q.match_id ?? null, about_match_id: q.about_match_id ?? null }, c.status, maintenant);
        if (!genre) return [];
        const s = scoreOfficiel(q);
        return [{ q, genre, score: genre === "perso" ? bonneReponse(q) : s ? `${s.domicile} – ${s.exterieur}` : null }];
      })
      // À saisir d'abord, puis les matchs les plus récents.
      .sort((a, b) => Number(a.score !== null) - Number(b.score !== null) || debut(b.q) - debut(a.q));
    return { concours: c, lignes };
  });
  const aSaisir = groupes.flatMap((g) => g.lignes).filter((l) => l.score === null).length;

  return (
    <section className="flex flex-col gap-8" data-testid="admin-scores">
      <div className="flex flex-col gap-2">
        <h1 className={classeTitre}>Scores des matchs</h1>
        <p className="text-sm text-kl-text-2">
          Saisissez le score des matchs de vos concours ouverts, dès qu&apos;ils sont terminés. Les points de vos participants
          sont recalculés dans la minute.
        </p>
      </div>

      {aSaisir > 0 ? (
        <p className="rounded-kl-control border border-kl-accent px-3 py-2 text-sm" data-testid="scores-a-saisir">
          {aSaisir} match{aSaisir > 1 ? "s" : ""} attend{aSaisir > 1 ? "ent" : ""} son score.
        </p>
      ) : null}

      {groupes.length === 0 ? (
        <p className="text-sm text-kl-muted">Aucun concours ouvert : les scores se saisissent ici une fois le concours ouvert et les matchs commencés.</p>
      ) : (
        groupes.map(({ concours: c, lignes }) => (
          <div key={c.id} className="flex flex-col gap-3" data-testid="scores-concours">
            <h2 className={classeSection}>{c.title}</h2>
            {lignes.length === 0 ? (
              <p className="text-sm text-kl-muted">Aucun match commencé pour l&apos;instant.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {lignes.map(({ q, genre, score }) => (
                  <li
                    key={q.id}
                    className={cn("flex flex-col gap-3 rounded-kl-control border bg-kl-surface p-4", score === null ? "border-kl-accent" : "border-kl-line")}
                    data-testid="match-score"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <p className="font-medium">{intitule(q)}</p>
                        <p className="text-xs text-kl-muted">{dateCoupEnvoi(instantVerrouillage(q)!)}</p>
                      </div>
                      <span className="rounded-full border border-kl-line px-2 py-0.5 text-xs text-kl-text-2" data-testid="score-en-vigueur">
                        {score ?? "À saisir"}
                      </span>
                    </div>
                    <details open={score === null}>
                      <summary className="cursor-pointer text-sm font-medium">{score === null ? "Saisir le score" : "Corriger le score"}</summary>
                      <div className="mt-2">
                        {genre === "catalogue" ? (
                          <ScoreDuMatch q={q} />
                        ) : (
                          <FormulaireReponse question={q.id} genre="score" choix={[]} corriger={score !== null} equipes={equipesMatchPerso(q)} />
                        )}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))
      )}

      <Link href="/pronos/admin" className={classeBoutonSecondaire}>Tous les concours</Link>
    </section>
  );
}
