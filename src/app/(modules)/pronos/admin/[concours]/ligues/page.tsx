// /pronos/admin/[concours]/ligues (P8) : mini-ligues d'un concours, gérées par l'admin du
// CSE seul (décision de Lucas, 07/12/2026) : créer, nommer, choisir les membres parmi les
// participants actifs, retirer, remettre les points à zéro, supprimer.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { remettreLigueAZero, retirerMembreLigue, supprimerLigue } from "@/app/(modules)/pronos/admin/actions";
import { classeBoutonSecondaire, classeSection, classeTitre } from "@/components/ecran-cse";
import { FormulaireAjoutMembres, FormulaireNouvelleLigue, FormulaireRenommerLigue } from "@/components/pronos-admin/ligues";
import { PastilleStatut } from "@/components/pronos-admin/pastille";
import { BoutonAction, BoutonConfirme } from "@/components/pronos-admin/questions";
import { exigerModule } from "@/lib/modules";
import { lireNoms, lireParticipants } from "@/lib/pronos";
import { exigerAdminPronos, lireConcoursAdminUn } from "@/lib/pronos-admin";
import { lireLiguesConcours, lireMembresConcours } from "@/lib/pronos-ligues";
import { MAX_MEMBRES_LIGUE, participantsAjoutables, periodeLigue } from "@/lib/pronos-ligues-regles";
import { dateCoupEnvoi, nomParticipant } from "@/lib/pronos-regles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageLiguesAdmin({ params }: PageProps<"/pronos/admin/[concours]/ligues">) {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu params={params} />
    </Suspense>
  );
}

async function Contenu({ params }: { params: Promise<{ concours: string }> }) {
  const session = exigerAdminPronos(await exigerModule("pronos"));
  const { concours: id } = await params;
  if (!UUID.test(id)) notFound();
  const c = await lireConcoursAdminUn(session, id);
  if (!c) notFound();
  const [ligues, membres, participants] = await Promise.all([
    lireLiguesConcours(session, id),
    lireMembresConcours(session, id),
    lireParticipants(session, id),
  ]);
  const noms = await lireNoms(session, participants.map((p) => p.user_id));
  const participantDe = new Map(participants.map((p) => [p.id, p]));
  const nomDe = (pid: string) => {
    const p = participantDe.get(pid);
    return p?.user_id ? nomParticipant(noms, p.user_id) : "Ancien membre";
  };
  const termine = c.status === "termine";

  return (
    <section className="flex flex-col gap-6" data-testid="admin-ligues">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className={classeTitre}>Ligues</h1>
          <PastilleStatut statut={c.status} />
        </div>
        <p className="text-sm text-kl-text-2">
          {c.title} · {ligues.length} ligue{ligues.length > 1 ? "s" : ""}. Vous êtes seul à gérer les ligues : leurs
          membres ne voient que le classement des ligues dont ils font partie.
        </p>
      </div>

      {ligues.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune ligue pour ce concours.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {ligues.map((l) => {
            const ids = membres.filter((m) => m.league_id === l.id).map((m) => m.participant_id);
            const ensemble = new Set(ids);
            const tries = ids.map((pid) => ({ pid, nom: nomDe(pid), exclu: participantDe.get(pid)?.excluded_at != null }))
              .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
            const ajoutables = participantsAjoutables(participants, ensemble)
              .map((p) => ({ id: p.id, nom: nomParticipant(noms, p.user_id) }))
              .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
            return (
              <li key={l.id} className="rounded-kl-control border border-kl-line bg-kl-surface" data-testid="ligue-admin">
                <details>
                  <summary className="cursor-pointer px-4 py-3 font-medium">
                    {l.name} · {ids.length} membre{ids.length > 1 ? "s" : ""}
                  </summary>
                  <div className="flex flex-col gap-5 border-t border-kl-line px-4 py-4">
                    <p className="text-sm text-kl-text-2" data-testid="periode-ligue">{periodeLigue(l.points_since, dateCoupEnvoi)}</p>
                    {c.status === "brouillon" ? null : (
                      <Link href={`/pronos/${c.id}/ligue/${l.id}`} className={classeBoutonSecondaire}>Voir le classement de la ligue</Link>
                    )}
                    <FormulaireRenommerLigue ligue={l.id} nom={l.name} />

                    <div className="flex flex-col gap-2">
                      <h2 className={classeSection}>Membres ({ids.length}/{MAX_MEMBRES_LIGUE})</h2>
                      {tries.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Aucun membre pour l&apos;instant.</p>
                      ) : (
                        <ul className="flex flex-col divide-y divide-kl-line">
                          {tries.map((m) => (
                            <li key={m.pid} className="flex items-center justify-between gap-3 py-2" data-testid="membre-ligue">
                              <span className="truncate text-sm">{m.nom}{m.exclu ? " · exclu du concours" : ""}</span>
                              <BoutonAction libelle="Retirer" action={retirerMembreLigue.bind(null, l.id, m.pid)} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="flex flex-col gap-2">
                      <h2 className={classeSection}>Ajouter des participants</h2>
                      <FormulaireAjoutMembres ligue={l.id} participants={ajoutables} />
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <BoutonConfirme
                        libelle="Remettre les points à zéro"
                        titre={`Remettre à zéro les points de « ${l.name} » ?`}
                        corps="La ligue ne comptera plus que les questions qui se verrouillent à partir de maintenant. Le classement du concours ne change pas et les membres restent."
                        valider="Remettre à zéro"
                        action={remettreLigueAZero.bind(null, l.id)}
                      />
                      <BoutonConfirme
                        libelle="Supprimer la ligue"
                        titre={`Supprimer « ${l.name} » ?`}
                        corps="La ligue et la liste de ses membres disparaissent. Les points du concours ne changent pas."
                        valider="Supprimer"
                        action={supprimerLigue.bind(null, l.id)}
                      />
                    </div>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}

      {termine ? (
        <p className="text-sm text-muted-foreground">Concours terminé : plus de nouvelle ligue.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <h2 className={classeSection}>Nouvelle ligue</h2>
          <FormulaireNouvelleLigue concours={c.id} />
        </div>
      )}
      <Link href={`/pronos/admin/${c.id}`} className={classeBoutonSecondaire}>Retour au concours</Link>
    </section>
  );
}
