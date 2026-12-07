// /pronos/[concours]/classement (P4b) : classement complet d'un concours, lu dans le
// cache du moteur (pronos.standings, P2). Exclus et anciens membres n'y figurent pas.
// Départage : points, scores exacts, bons résultats, date d'inscription (P2).
// Concours inconnu, d'un autre CSE ou en brouillon → introuvable.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { classeBoutonSecondaire, classeTitre } from "@/components/ecran-cse";
import { TableauClassement, heureMiseAJour, type LigneAffichee } from "@/components/pronos/tableau-classement";
import { exigerModule } from "@/lib/modules";
import { lireClassement, lireNoms, lireParticipants, lireParticipations, lireUnConcours } from "@/lib/pronos";
import { nomParticipant } from "@/lib/pronos-regles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageClassement({ params }: PageProps<"/pronos/[concours]/classement">) {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu params={params} />
    </Suspense>
  );
}

async function Contenu({ params }: { params: Promise<{ concours: string }> }) {
  const session = await exigerModule("pronos");
  const { concours: id } = await params;
  if (!UUID.test(id)) notFound();
  const concours = await lireUnConcours(session, id);
  if (!concours) notFound();

  const [classement, participants, participations] = await Promise.all([
    lireClassement(session, id),
    lireParticipants(session, id),
    lireParticipations(session, [id]),
  ]);
  const compteDe = new Map(participants.map((p) => [p.id, p.user_id]));
  const noms = await lireNoms(session, classement.map((l) => compteDe.get(l.participant_id) ?? null));
  const moi = participations[0]?.id;
  const lignes: LigneAffichee[] = classement.map((l) => ({
    participantId: l.participant_id,
    rang: l.rank,
    nom: nomParticipant(noms, compteDe.get(l.participant_id) ?? null),
    points: l.points,
    exacts: l.exact_count,
    bons: l.outcome_count,
    moi: l.participant_id === moi,
  }));
  const miseAJour = heureMiseAJour(classement.map((l) => l.computed_at));

  return (
    <section className="flex flex-col gap-6" data-testid="page-classement">
      <div className="flex flex-col gap-1">
        <h1 className={classeTitre}>Classement</h1>
        <p className="text-sm text-kl-text-2">{concours.title}</p>
      </div>
      {lignes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Le classement apparaîtra après les premiers matchs comptés.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="rounded-kl-control bg-kl-surface-2/60">
            <TableauClassement concours={id} lignes={lignes} />
          </div>
          <p className="text-xs text-kl-muted">
            {lignes.length} participant{lignes.length > 1 ? "s" : ""}
            {miseAJour ? ` · mis à jour le ${miseAJour}` : ""} · À égalité de points : scores exacts, puis bons
            résultats, puis date d&apos;inscription.
          </p>
        </div>
      )}
      <Link href={`/pronos/${id}`} className={classeBoutonSecondaire}>Retour au concours</Link>
    </section>
  );
}
