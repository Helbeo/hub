// Score d'un match du catalogue pour le concours du CSE (P7) : origine du score en vigueur,
// saisie ou correction, effacement. Partagé par les pages Scores et Questions.
import { effacerScoreMatch } from "@/app/(modules)/pronos/admin/actions";
import { BoutonAction, FormulaireScoreMatch } from "@/components/pronos-admin/questions";
import { nomEquipe, scoreOfficiel, type QuestionLue } from "@/lib/pronos-regles";

export function ScoreDuMatch({ q }: { q: QuestionLue }) {
  if (!q.match) return null;
  const s = scoreOfficiel(q);
  const auCatalogue = q.match.status === "termine" && q.match.home_score !== null;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-kl-muted" data-testid="source-score">
        {!s
          ? "Pas encore de score : saisissez-le à la fin du temps réglementaire (sans prolongation ni tirs au but)."
          : s.source === "cse"
            ? `Score que vous avez saisi : ${s.domicile} – ${s.exterieur}.`
            : `Score proposé par le catalogue : ${s.domicile} – ${s.exterieur} (vous pouvez le corriger pour votre concours).`}
      </p>
      <FormulaireScoreMatch
        question={q.id}
        domicile={s?.domicile ?? null}
        exterieur={s?.exterieur ?? null}
        nomDomicile={nomEquipe(q.match.home, q.match.home_label)}
        nomExterieur={nomEquipe(q.match.away, q.match.away_label)}
      />
      {s?.source === "cse" ? (
        <BoutonAction
          libelle={auCatalogue ? "Revenir au score du catalogue" : "Effacer mon score"}
          action={effacerScoreMatch.bind(null, q.id)}
        />
      ) : null}
    </div>
  );
}
