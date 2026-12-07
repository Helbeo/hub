// /pronos/[concours]/ligue/[ligue] (P8) : classement d'une mini-ligue. Visible par ses
// membres et par les admins du CSE (RLS, migration 17) ; sinon introuvable. Points du
// concours, limités aux membres non exclus et, après une remise à zéro par l'admin, aux
// questions verrouillées depuis. Même départage que le concours.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { classeBoutonSecondaire, classeTitre } from "@/components/ecran-cse";
import { TableauClassement, type LigneAffichee } from "@/components/pronos/tableau-classement";
import { exigerModule } from "@/lib/modules";
import { lireNoms, lireParticipants, lireParticipations, lireUnConcours } from "@/lib/pronos";
import { lireClassementLigue, lireUneLigue } from "@/lib/pronos-ligues";
import { periodeLigue } from "@/lib/pronos-ligues-regles";
import { dateCoupEnvoi, nomParticipant } from "@/lib/pronos-regles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageLigue({ params }: PageProps<"/pronos/[concours]/ligue/[ligue]">) {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu params={params} />
    </Suspense>
  );
}

async function Contenu({ params }: { params: Promise<{ concours: string; ligue: string }> }) {
  const session = await exigerModule("pronos");
  const { concours: id, ligue: ligueId } = await params;
  if (!UUID.test(id) || !UUID.test(ligueId)) notFound();
  const [concours, ligue] = await Promise.all([lireUnConcours(session, id), lireUneLigue(session, id, ligueId)]);
  if (!concours || !ligue) notFound();

  const [classement, participants, participations] = await Promise.all([
    lireClassementLigue(ligue),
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

  return (
    <section className="flex flex-col gap-6" data-testid="page-ligue">
      <div className="flex flex-col gap-1">
        <h1 className={classeTitre}>{ligue.name}</h1>
        <p className="text-sm text-kl-text-2">Ligue du concours {concours.title}</p>
      </div>
      {lignes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Cette ligue n&apos;a pas encore de membre.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="rounded-kl-control bg-kl-surface-2/60">
            <TableauClassement concours={id} lignes={lignes} />
          </div>
          <p className="text-xs text-kl-muted" data-testid="periode-ligue">
            {lignes.length} membre{lignes.length > 1 ? "s" : ""} · {periodeLigue(ligue.points_since, dateCoupEnvoi)} À égalité de
            points : scores exacts, puis bons résultats, puis date d&apos;inscription.
          </p>
        </div>
      )}
      <Link href={`/pronos/${id}`} className={classeBoutonSecondaire}>Retour au concours</Link>
    </section>
  );
}
