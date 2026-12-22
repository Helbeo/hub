// admin.<domaine>/pronos/[competition] (P6) : matchs d'une compétition du catalogue ; statut
// (prévu, reporté, annulé), coup d'envoi (tant qu'il n'est pas passé), affiche des phases finales.
// Aucun score : l'admin de chaque client saisit ceux de ses concours.
// Super-admins seulement ; la base revérifie chaque action.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { classeBoutonSecondaire, classeTitre } from "@/components/ecran-cse";
import { FormulaireAffiche, FormulaireCoupEnvoi, FormulaireStatut } from "@/components/pronos-editeur/formulaires";
import { exigerSuperAdmin } from "@/lib/super-admin";
import { isoVersParis } from "@/lib/pronos-admin-regles";
import { lireCompetitionsEditeur, lireEquipes, lireMatchsEditeur } from "@/lib/pronos-editeur";
import { LIBELLE_STATUT_MATCH, etatMatchEditeur } from "@/lib/pronos-editeur-regles";
import { dateCoupEnvoi, drapeau, nomEquipe } from "@/lib/pronos-regles";
import { Squelette } from "@/components/squelette";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageEditeurCompetition({ params }: PageProps<"/plateforme/pronos/[competition]">) {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu params={params} />
    </Suspense>
  );
}

async function Contenu({ params }: { params: Promise<{ competition: string }> }) {
  await exigerSuperAdmin();
  const { competition: id } = await params;
  if (!UUID.test(id)) notFound();
  const c = (await lireCompetitionsEditeur()).find((x) => x.id === id);
  if (!c) notFound();
  const [matchs, equipes] = await Promise.all([lireMatchsEditeur(id), lireEquipes(c.sport)]);
  const maintenant = new Date();
  const etats = new Map(matchs.map((m) => [m.id, etatMatchEditeur(m, maintenant)]));

  return (
    <section className="flex flex-col gap-6" data-testid="editeur-competition">
      <div className="flex flex-col gap-1">
        <h1 className={classeTitre}>{c.name} {c.season}</h1>
        <p className="text-sm text-kl-text-2">{matchs.length} match{matchs.length > 1 ? "s" : ""} au catalogue</p>
      </div>

      <ul className="flex flex-col gap-3">
        {matchs.map((m) => {
          const e = etats.get(m.id)!;
          const domicile = nomEquipe(m.home, m.home_label);
          const exterieur = nomEquipe(m.away, m.away_label);
          return (
            <li key={m.id} className="flex flex-col gap-3 rounded-kl-control border border-kl-line bg-kl-surface p-4" data-testid="match-editeur">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="font-medium">
                    {drapeau(m.home?.flag)} {domicile} – {exterieur} {drapeau(m.away?.flag)}
                  </p>
                  <p className="text-xs text-kl-muted">{m.stage.name} · {dateCoupEnvoi(m.kickoff_at)}</p>
                </div>
                <span className="rounded-full border border-kl-line px-2 py-0.5 text-xs text-kl-text-2" data-testid="statut-match">
                  {LIBELLE_STATUT_MATCH[m.status]}
                </span>
              </div>
              {e.statutModifiable ? (
                <details className="flex flex-col gap-2">
                  <summary className="cursor-pointer text-sm font-medium">Statut</summary>
                  <div className="pt-2">
                    <FormulaireStatut match={m.id} statut={m.status} />
                  </div>
                </details>
              ) : null}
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

      <Link href="/pronos" className={classeBoutonSecondaire}>Toutes les compétitions</Link>
    </section>
  );
}
