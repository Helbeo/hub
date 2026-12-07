// En-tête d'une question PRONOS (P4a, P4b) : affiche avec drapeaux, phase, score final,
// coup d'envoi ou clôture. Composant serveur, sans lecture.
import { dateCoupEnvoi, drapeau, instantVerrouillage, intitule, scoreOfficiel, type QuestionLue } from "@/lib/pronos-regles";

export const pts = (n: number) => `${n} pt${n > 1 ? "s" : ""}`;

export function EnTeteQuestion({ q }: { q: QuestionLue }) {
  const verrouillage = instantVerrouillage(q);
  const m = q.match;
  const score = scoreOfficiel(q);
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
        {score ? `Score final : ${score.domicile} – ${score.exterieur} · ` : ""}
        {verrouillage ? `${m ? "Coup d'envoi" : "Clôture"} : ${dateCoupEnvoi(verrouillage)}` : ""}
        {!m ? ` · ${pts(q.points)}` : ""}
      </p>
    </div>
  );
}
