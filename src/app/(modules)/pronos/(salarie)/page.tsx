// /pronos (P4a, P4b) : concours du CSE. En tête, ce qu'il reste à pronostiquer (saisie
// ouverte, pas encore de prono) ; puis les concours ouverts et terminés, avec le rang
// de l'utilisateur quand il est classé.
// Sur ordinateur (P9) : à droite, mon bilan et les prochains coups d'envoi.
// Tout est lu après la garde du module, sous RLS et filtré sur le CSE de la session.
import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { classeBoutonSecondaire, classeSection, classeTitre } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";
import { estAdminDuCse } from "@/lib/session-state";
import { majuscule, motsClient } from "@/lib/clients-regles";
import { estEditeur } from "@/lib/pronos-editeur";
import { lireConcours, lireMesRangs, lireParticipations, lirePronos, lireQuestions } from "@/lib/pronos";
import { aFaire, dateCoupEnvoi, etatSaisie, instantVerrouillage, intitule, rangCourt, resumeProno, trierQuestions } from "@/lib/pronos-regles";
import { Chiffres, Colonnes, Encart, EnTetePage, Lateral, Principal } from "@/components/pronos/mise-en-page";
import { cn } from "@/lib/utils";
import { Squelette } from "@/components/squelette";

export default function PagePronos() {
  return (
    <Suspense fallback={<Squelette />}>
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

  // Panneau latéral sur ordinateur (P9) : mon bilan et les prochains coups d'envoi, que le
  // prono soit fait ou non (lectures déjà faites ci-dessus, rien de plus en base).
  const totalPoints = rangs.reduce((s, r) => s + r.points, 0);
  const meilleur = rangs.length > 0 ? rangs.reduce((a, b) => (b.rank < a.rank ? b : a)) : null;
  const enCours = new Map(ouverts.map((c) => [c.id, c]));
  const calendrier = trierQuestions(questions.filter((q) => enCours.has(q.contest_id) && etatSaisie(q, maintenant).ouverte))
    .slice(0, 6)
    .map((q) => ({ q, c: enCours.get(q.contest_id)! }));
  const pronoDe = (id: string) => pronos.find((p) => p.question_id === id) ?? null;

  return (
    <Colonnes testId="module-pronos">
      <EnTetePage>
        <h1 className={classeTitre}>PRONOS</h1>
        {concours.length > 0 ? (
          <p className="hidden text-sm text-kl-text-2 lg:block">
            {ouverts.length} concours en cours{termines.length > 0 ? ` · ${termines.length} terminé${termines.length > 1 ? "s" : ""}` : ""}
          </p>
        ) : null}
      </EnTetePage>

      <Principal>
        {concours.length === 0 ? (
          <p className="text-sm text-muted-foreground max-lg:order-1" data-testid="aucun-concours">
            Aucun concours pour le moment. {majuscule(motsClient(session.tenant.kind).votre)} vous préviendra à l&apos;ouverture du prochain.
          </p>
        ) : null}

        {prochaines.length > 0 ? (
          <div className="flex flex-col gap-3 max-lg:order-2" data-testid="a-faire">
            <h2 className={classeSection}>À pronostiquer</h2>
            <ul className="flex flex-col divide-y divide-kl-line rounded-kl-control bg-kl-surface-2">
              {prochaines.map(({ q, c }) => (
                <li key={q.id}>
                  <Link href={`/pronos/${c.id}#q-${q.id}`} className="flex items-center justify-between gap-3 px-3 py-3 hover:bg-kl-line/40">
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-medium">{intitule(q)}</span>
                      <span className="text-xs text-kl-muted">
                        Avant le {dateCoupEnvoi(instantVerrouillage(q)!)}
                        <span className="hidden lg:inline"> · {c.title}</span>
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-kl-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {ouverts.length > 0 ? (
          <div className="flex flex-col gap-3 max-lg:order-3">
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
          <div className="flex flex-col gap-3 max-lg:order-4">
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
      </Principal>

      <Lateral titre="Mon tableau de bord">
        {participations.length > 0 ? (
          <Encart titre="Mon bilan" testId="mon-bilan">
            <Chiffres
              items={[
                { libelle: `Concours joué${participations.length > 1 ? "s" : ""}`, valeur: participations.length },
                { libelle: "Pronos enregistrés", valeur: pronos.length },
                { libelle: "Points au total", valeur: totalPoints },
                { libelle: "Meilleur rang", valeur: meilleur ? rangCourt(meilleur.rank) : "—" },
              ]}
            />
          </Encart>
        ) : concours.length > 0 ? (
          <Encart titre="Mon bilan" testId="mon-bilan">
            <p className="text-sm text-kl-text-2">Votre premier pronostic vous inscrit au concours. Vos chiffres apparaîtront ici.</p>
          </Encart>
        ) : null}

        {calendrier.length > 0 ? (
          <Encart titre="Prochains coups d'envoi" testId="calendrier">
            <ul className="flex flex-col gap-2">
              {calendrier.map(({ q, c }) => {
                const p = pronoDe(q.id);
                return (
                  <li key={q.id}>
                    <Link href={`/pronos/${c.id}#q-${q.id}`} className="flex items-center justify-between gap-3 rounded-kl-control bg-kl-surface px-3 py-2 hover:bg-kl-line/40">
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium">{intitule(q)}</span>
                        <span className="truncate text-xs text-kl-muted">{dateCoupEnvoi(instantVerrouillage(q)!)}</span>
                      </span>
                      <span className={cn("shrink-0 text-xs font-semibold", p ? "text-kl-text-2" : "text-kl-accent-text")}>
                        {p ? resumeProno(q, p) : "À faire"}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Encart>
        ) : null}

        <div className="flex flex-col gap-6 max-lg:order-5 lg:gap-2">
          {estAdminDuCse(session) ? (
            <Link href="/pronos/admin" className={classeBoutonSecondaire} data-testid="lien-admin-pronos">Gérer les concours</Link>
          ) : null}
          {editeur ? (
            <Link href="/pronos/editeur" className={classeBoutonSecondaire} data-testid="lien-editeur">Saisir les scores (Éditeur)</Link>
          ) : null}
          <Link href="/" className={classeBoutonSecondaire}>Retour à l&apos;accueil</Link>
        </div>
      </Lateral>
    </Colonnes>
  );
}

/** « · 3e, 12 pts » : rang de l'utilisateur dans un concours, s'il est classé. */
function MonRang({ rang }: { rang: { rank: number; points: number } | null }) {
  if (!rang) return null;
  return <span data-testid="mon-rang">· {rangCourt(rang.rank)}, {rang.points} pt{rang.points > 1 ? "s" : ""}</span>;
}
