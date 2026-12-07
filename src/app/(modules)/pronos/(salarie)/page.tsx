// /pronos (P4a, P4b) : concours du CSE. En tête, ce qu'il reste à pronostiquer (saisie
// ouverte, pas encore de prono) ; puis les concours ouverts et terminés, avec le rang
// de l'utilisateur quand il est classé.
// Tout est lu après la garde du module, sous RLS et filtré sur le CSE de la session.
import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { classeBoutonSecondaire, classeSection, classeTitre } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";
import { estAdminDuCse } from "@/lib/session-state";
import { estEditeur } from "@/lib/pronos-editeur";
import { lireConcours, lireMesRangs, lireParticipations, lirePronos, lireQuestions } from "@/lib/pronos";
import { aFaire, dateCoupEnvoi, instantVerrouillage, intitule, rangCourt, trierQuestions } from "@/lib/pronos-regles";

export default function PagePronos() {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  const session = await exigerModule("pronos");
  const [concours, editeur] = await Promise.all([lireConcours(session), estEditeur(session)]);
  const ids = concours.map((c) => c.id);
  const [questions, participations] = await Promise.all([lireQuestions(session, ids), lireParticipations(session, ids)]);
  const [pronos, rangs] = await Promise.all([
    lirePronos(session, participations.map((p) => p.id)),
    lireMesRangs(session, participations.map((p) => p.id)),
  ]);
  const rangDe = (id: string) => rangs.find((r) => r.contest_id === id) ?? null;
  const maintenant = new Date();

  const ouverts = concours.filter((c) => c.status === "ouvert");
  const termines = concours.filter((c) => c.status === "termine");
  const restant = (id: string) =>
    trierQuestions(aFaire(questions.filter((q) => q.contest_id === id), pronos, maintenant));
  const prochaines = ouverts.flatMap((c) => restant(c.id).map((q) => ({ q, c }))).slice(0, 5);

  return (
    <section className="flex flex-col gap-6" data-testid="module-pronos">
      <h1 className={classeTitre}>PRONOS</h1>

      {concours.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="aucun-concours">
          Aucun concours pour le moment. Votre CSE vous préviendra à l&apos;ouverture du prochain.
        </p>
      ) : null}

      {prochaines.length > 0 ? (
        <div className="flex flex-col gap-3" data-testid="a-faire">
          <h2 className={classeSection}>À pronostiquer</h2>
          <ul className="flex flex-col divide-y divide-kl-line rounded-kl-control bg-kl-surface-2">
            {prochaines.map(({ q, c }) => (
              <li key={q.id}>
                <Link href={`/pronos/${c.id}#q-${q.id}`} className="flex items-center justify-between gap-3 px-3 py-3 hover:bg-kl-line/40">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{intitule(q)}</span>
                    <span className="text-xs text-kl-muted">Avant le {dateCoupEnvoi(instantVerrouillage(q)!)}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-kl-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {ouverts.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h2 className={classeSection}>Concours en cours</h2>
          <ul className="flex flex-col gap-3">
            {ouverts.map((c) => {
              const n = restant(c.id).length;
              return (
                <li key={c.id}>
                  <Link href={`/pronos/${c.id}`} className={classeBoutonSecondaire} data-testid="concours">
                    <span className="flex w-full items-center justify-between gap-3">
                      <span className="truncate">{c.title}</span>
                      <span className="flex shrink-0 gap-2 text-sm font-normal text-kl-muted">
                        <span data-testid="compteur-a-faire">{n === 0 ? "À jour" : `${n} à faire`}</span>
                        <MonRang rang={rangDe(c.id)} />
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {termines.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h2 className={classeSection}>Concours terminés</h2>
          <ul className="flex flex-col gap-2">
            {termines.map((c) => (
              <li key={c.id}>
                <Link href={`/pronos/${c.id}`} className="text-sm text-kl-text-2 underline-offset-4 hover:underline">
                  {c.title}
                </Link>{" "}
                <span className="text-sm text-kl-muted"><MonRang rang={rangDe(c.id)} /></span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {estAdminDuCse(session) ? (
        <Link href="/pronos/admin" className={classeBoutonSecondaire} data-testid="lien-admin-pronos">Gérer les concours</Link>
      ) : null}
      {editeur ? (
        <Link href="/pronos/editeur" className={classeBoutonSecondaire} data-testid="lien-editeur">Saisir les scores (Éditeur)</Link>
      ) : null}
      <Link href="/" className={classeBoutonSecondaire}>Retour à l&apos;accueil</Link>
    </section>
  );
}

/** « · 3e, 12 pts » : rang de l'utilisateur dans un concours, s'il est classé. */
function MonRang({ rang }: { rang: { rank: number; points: number } | null }) {
  if (!rang) return null;
  return <span data-testid="mon-rang">· {rangCourt(rang.rank)}, {rang.points} pt{rang.points > 1 ? "s" : ""}</span>;
}
