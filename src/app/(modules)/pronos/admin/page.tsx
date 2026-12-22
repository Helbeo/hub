// /pronos/admin (P5a) : concours du CSE, brouillons compris, pour ses admins.
// Garde du module puis rôle admin (sinon « introuvable »), lectures filtrées sur le CSE.
import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { classeBouton, classeBoutonSecondaire, classeTitre } from "@/components/ecran-cse";
import { PastilleStatut } from "@/components/pronos-admin/pastille";
import { dateLongue } from "@/lib/invitations";
import { exigerModule } from "@/lib/modules";
import { lireQuestions } from "@/lib/pronos";
import { exigerAdminPronos, lireConcoursAdmin } from "@/lib/pronos-admin";
import { scoreAGerer } from "@/lib/pronos-admin-regles";
import { scoreOfficiel } from "@/lib/pronos-regles";
import { Squelette } from "@/components/squelette";

export default function PageAdminConcours() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  const session = exigerAdminPronos(await exigerModule("pronos"));
  const concours = await lireConcoursAdmin(session);
  const ouverts = concours.filter((c) => c.status === "ouvert");
  const maintenant = new Date();
  const aSaisir = (await lireQuestions(session, ouverts.map((c) => c.id))).filter(
    (q) =>
      scoreAGerer({ ...q, match_id: q.match_id ?? null, about_match_id: q.about_match_id ?? null }, "ouvert", maintenant) !== null &&
      q.status !== "resolue" &&
      !scoreOfficiel(q),
  ).length;
  return (
    <section className="flex flex-col gap-6" data-testid="admin-pronos">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className={classeTitre}>Concours PRONOS</h1>
      </div>
      <Link href="/pronos/admin/nouveau" className={classeBouton}>Nouveau concours</Link>
      {ouverts.length > 0 ? (
        <Link href="/pronos/admin/scores" className={classeBoutonSecondaire} data-testid="lien-scores">
          {aSaisir > 0 ? `Saisir les scores (${aSaisir} en attente)` : "Scores des matchs"}
        </Link>
      ) : null}
      {concours.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun concours. Créez le premier à partir d&apos;une compétition du catalogue.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-kl-line rounded-kl-control border border-kl-line bg-kl-surface">
          {concours.map((c) => (
            <li key={c.id}>
              <Link href={`/pronos/admin/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-kl-surface-2" data-testid="concours-admin">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{c.title}</span>
                  <span className="text-xs text-kl-muted">
                    {c.competition ? `${c.competition.name} · ` : "Questions libres · "}clôture le {dateLongue(c.closes_at)}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <PastilleStatut statut={c.status} />
                  <ChevronRight className="size-4 text-kl-muted" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
