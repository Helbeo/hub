// /pronos/editeur/[competition] (P6) : matchs d'une compétition du catalogue ; résultat
// et statut, coup d'envoi (tant qu'il n'est pas passé), affiche des phases finales.
// Super-admins seulement (sinon « introuvable ») ; la base revérifie chaque action.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { classeBoutonSecondaire, classeTitre } from "@/components/ecran-cse";
import { FormulaireAffiche, FormulaireCoupEnvoi, FormulaireResultat } from "@/components/pronos-editeur/formulaires";
import { exigerModule } from "@/lib/modules";
import { isoVersParis } from "@/lib/pronos-admin-regles";
import { exigerEditeur, lireCompetitionsEditeur, lireEquipes, lireMatchsEditeur } from "@/lib/pronos-editeur";
import { LIBELLE_STATUT_MATCH, etatMatchEditeur } from "@/lib/pronos-editeur-regles";
import { dateCoupEnvoi, drapeau, nomEquipe } from "@/lib/pronos-regles";
import { cn } from "@/lib/utils";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageEditeurCompetition({ params }: PageProps<"/pronos/editeur/[competition]">) {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu params={params} />
    </Suspense>
  );
}

async function Contenu({ params }: { params: Promise<{ competition: string }> }) {
  await exigerEditeur(await exigerModule("pronos"));
  const { competition: id } = await params;
  if (!UUID.test(id)) notFound();
  const c = (await lireCompetitionsEditeur()).find((x) => x.id === id);
  if (!c) notFound();
  const [matchs, equipes] = await Promise.all([lireMatchsEditeur(id), lireEquipes(c.sport)]);
  const maintenant = new Date();
  const etats = new Map(matchs.map((m) => [m.id, etatMatchEditeur(m, maintenant)]));
  const aSaisir = matchs.filter((m) => etats.get(m.id)!.aSaisir).length;

  return (
    <section className="flex flex-col gap-6" data-testid="editeur-competition">
      <div className="flex flex-col gap-1">
        <h1 className={classeTitre}>{c.name} {c.season}</h1>
        <p className="text-sm text-kl-text-2">{matchs.length} match{matchs.length > 1 ? "s" : ""} au catalogue</p>
      </div>

      {aSaisir > 0 ? (
        <p className="rounded-kl-control border border-kl-accent px-3 py-2 text-sm" data-testid="a-saisir">
          {aSaisir} match{aSaisir > 1 ? "s" : ""} attend{aSaisir > 1 ? "ent" : ""} son résultat.
        </p>
      ) : null}

      <ul className="flex flex-col gap-3">
        {matchs.map((m) => {
          const e = etats.get(m.id)!;
          const domicile = nomEquipe(m.home, m.home_label);
          const exterieur = nomEquipe(m.away, m.away_label);
          const score = m.home_score !== null && m.away_score !== null ? `${m.home_score} – ${m.away_score}` : null;
          return (
            <li key={m.id} className={cn("flex flex-col gap-3 rounded-kl-control border bg-kl-surface p-4", e.aSaisir ? "border-kl-accent" : "border-kl-line")} data-testid="match-editeur">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="font-medium">
                    {drapeau(m.home?.flag)} {domicile} – {exterieur} {drapeau(m.away?.flag)}
                  </p>
                  <p className="text-xs text-kl-muted">{m.stage.name} · {dateCoupEnvoi(m.kickoff_at)}</p>
                  {score ? <p className="text-sm" data-testid="score-match">Score : <span className="font-semibold">{score}</span></p> : null}
                </div>
                <span className="rounded-full border border-kl-line px-2 py-0.5 text-xs text-kl-text-2" data-testid="statut-match">
                  {LIBELLE_STATUT_MATCH[m.status]}
                </span>
              </div>
              <details open={e.aSaisir} className="flex flex-col gap-2">
                <summary className="cursor-pointer text-sm font-medium">Résultat et statut</summary>
                <div className="pt-2">
                  {e.afficheComplete ? null : (
                    <p className="mb-2 text-xs text-kl-muted">Affiche incomplète : renseignez les deux équipes avant de passer le match en cours ou terminé.</p>
                  )}
                  <FormulaireResultat
                    match={m.id}
                    statut={m.status}
                    domicile={m.home_score}
                    exterieur={m.away_score}
                    nomDomicile={domicile}
                    nomExterieur={exterieur}
                  />
                </div>
              </details>
              {e.dateModifiable ? (
                <details className="flex flex-col gap-2">
                  <summary className="cursor-pointer text-sm font-medium">Coup d&apos;envoi</summary>
                  <div className="pt-2">
                    <FormulaireCoupEnvoi match={m.id} valeur={isoVersParis(m.kickoff_at)} />
                  </div>
                </details>
              ) : null}
              {e.afficheModifiable ? (
                <details open={!e.afficheComplete} className="flex flex-col gap-2">
                  <summary className="cursor-pointer text-sm font-medium">Affiche</summary>
                  <div className="pt-2">
                    <FormulaireAffiche match={m.id} domicile={m.home_team_id} exterieur={m.away_team_id} equipes={equipes} />
                  </div>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>

      <Link href="/pronos/editeur" className={classeBoutonSecondaire}>Toutes les compétitions</Link>
    </section>
  );
}
