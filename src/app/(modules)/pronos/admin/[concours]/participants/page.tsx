// /pronos/admin/[concours]/participants (P5b) : participants d'un concours, pour ses admins.
// Exclure (hors classement, saisie refusée) avec confirmation, ou réintégrer : le
// participant retrouve ses points au recalcul suivant (décision de Lucas, P3).
// Anciens membres (anonymisés) : comptés, jamais nommés ni modifiables.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exclureParticipant } from "@/app/(modules)/pronos/admin/actions";
import { classeBoutonSecondaire, classeTitre } from "@/components/ecran-cse";
import { PastilleStatut } from "@/components/pronos-admin/pastille";
import { BoutonAction, BoutonConfirme } from "@/components/pronos-admin/questions";
import { dateLongue } from "@/lib/invitations";
import { exigerModule } from "@/lib/modules";
import { lireClassement, lireNoms, lireParticipants } from "@/lib/pronos";
import { exigerAdminPronos, lireConcoursAdminUn } from "@/lib/pronos-admin";
import { nomParticipant, rangCourt } from "@/lib/pronos-regles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageParticipantsAdmin({ params }: PageProps<"/pronos/admin/[concours]/participants">) {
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
  const [participants, classement] = await Promise.all([lireParticipants(session, id), lireClassement(session, id)]);
  const actifs = participants.filter((p) => p.user_id !== null);
  const anciens = participants.length - actifs.length;
  const noms = await lireNoms(session, actifs.map((p) => p.user_id));
  const ligneDe = new Map(classement.map((l) => [l.participant_id, l]));
  const lignes = actifs
    .map((p) => ({ p, nom: nomParticipant(noms, p.user_id), rang: ligneDe.get(p.id) ?? null }))
    .sort((a, b) => (a.rang?.rank ?? Infinity) - (b.rang?.rank ?? Infinity) || a.nom.localeCompare(b.nom, "fr"));
  const termine = c.status === "termine";

  return (
    <section className="flex flex-col gap-6" data-testid="admin-participants">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className={classeTitre}>Participants</h1>
          <PastilleStatut statut={c.status} />
        </div>
        <p className="text-sm text-kl-text-2">
          {c.title} · {actifs.length} participant{actifs.length > 1 ? "s" : ""}
          {anciens > 0 ? ` · ${anciens} ancien${anciens > 1 ? "s" : ""} membre${anciens > 1 ? "s" : ""} (anonymisé${anciens > 1 ? "s" : ""})` : ""}
        </p>
      </div>
      {lignes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Personne n&apos;a encore rejoint ce concours.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-kl-line rounded-kl-control border border-kl-line bg-kl-surface">
          {lignes.map(({ p, nom, rang }) => {
            const exclu = p.excluded_at !== null;
            return (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" data-testid="participant-admin">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{nom}</span>
                  <span className="text-xs text-kl-muted">
                    Inscrit le {dateLongue(p.joined_at)}
                    {exclu ? " · exclu" : rang ? ` · ${rangCourt(rang.rank)}, ${rang.points} pt${rang.points > 1 ? "s" : ""}` : ""}
                  </span>
                </span>
                {termine ? null : exclu ? (
                  <BoutonAction libelle="Réintégrer" action={exclureParticipant.bind(null, p.id, false)} />
                ) : (
                  <BoutonConfirme
                    libelle="Exclure"
                    titre={`Exclure ${nom} ?`}
                    corps="Il sort du classement et ne peut plus pronostiquer. Vous pourrez le réintégrer : il retrouvera ses points."
                    valider="Exclure"
                    action={exclureParticipant.bind(null, p.id, true)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Link href={`/pronos/admin/${c.id}`} className={classeBoutonSecondaire}>Retour au concours</Link>
    </section>
  );
}
