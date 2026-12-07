// /pronos/admin/[concours] (P5a) : un concours du CSE pour ses admins. Statut (ouvrir,
// terminer, avec confirmation), réglages (titre, dates ; barème en brouillon seulement),
// règlement (nouvelle version), liens vers les questions et les participants (P5b).
// Concours inconnu, d'un autre CSE ou identifiant mal formé → introuvable.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, X } from "lucide-react";
import { Message, classeBoutonSecondaire, classeSection, classeTitre } from "@/components/ecran-cse";
import { BoutonStatut, FormulaireReglages, FormulaireReglement } from "@/components/pronos-admin/formulaires";
import { PastilleStatut } from "@/components/pronos-admin/pastille";
import { exigerModule } from "@/lib/modules";
import { lireParticipants, lireQuestions, lireReglement } from "@/lib/pronos";
import { exigerAdminPronos, lireConcoursAdminUn } from "@/lib/pronos-admin";
import { isoVersParis, modeleReglement } from "@/lib/pronos-admin-regles";
import { trierQuestions } from "@/lib/pronos-regles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PageAdminUnConcours({ params }: PageProps<"/pronos/admin/[concours]">) {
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

  const [questions, participants, reglement] = await Promise.all([
    lireQuestions(session, [id]),
    lireParticipants(session, id),
    lireReglement(session, id),
  ]);
  const actives = trierQuestions(questions.filter((q) => q.status !== "annulee"));
  const annulees = questions.length - actives.length;
  const maintenant = new Date();
  // Questions libres verrouillées sans bonne réponse (la saisir : page Questions).
  const aResoudre = actives.filter((q) => !q.match_id && q.status === "ouverte" && q.locks_at && maintenant >= new Date(q.locks_at)).length;
  const inscrits = participants.filter((p) => p.user_id !== null).length;
  const termine = c.status === "termine";

  return (
    <section className="flex flex-col gap-8" data-testid="admin-concours">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className={classeTitre}>{c.title}</h1>
          <PastilleStatut statut={c.status} />
        </div>
        <p className="text-sm text-kl-text-2">
          {c.competition ? `${c.competition.name} (${c.competition.season})` : "Questions libres"} · {actives.length} question
          {actives.length > 1 ? "s" : ""} · {inscrits} participant{inscrits > 1 ? "s" : ""}
        </p>
        {c.status !== "brouillon" ? (
          <Link href={`/pronos/${c.id}`} className="self-start text-sm font-medium text-kl-accent-text underline-offset-4 hover:underline">
            Voir le concours côté membres
          </Link>
        ) : null}
      </div>

      <div className="flex flex-col gap-3" data-testid="bloc-statut">
        <h2 className={classeSection}>Statut</h2>
        {c.status === "brouillon" ? (
          <>
            <p className="text-sm text-kl-text-2">Brouillon : invisible des membres. Pour l&apos;ouvrir :</p>
            <ul className="flex flex-col gap-1 text-sm">
              <Condition ok={reglement !== null}>Règlement publié</Condition>
              <Condition ok={actives.length > 0}>Au moins une question</Condition>
            </ul>
            <BoutonStatut concours={c.id} statut="ouvert" />
          </>
        ) : c.status === "ouvert" ? (
          <>
            <p className="text-sm text-kl-text-2">Ouvert : les membres pronostiquent. Barème figé.</p>
            <BoutonStatut concours={c.id} statut="termine" />
          </>
        ) : (
          <Message>Concours terminé : plus rien ne se modifie. Le classement reste consultable.</Message>
        )}
      </div>

      {termine ? null : (
        <div className="flex flex-col gap-3">
          <h2 className={classeSection}>Réglages</h2>
          <FormulaireReglages
            v={{
              concours: c.id,
              brouillon: c.status === "brouillon",
              titre: c.title,
              cloture: isoVersParis(c.closes_at),
              resolution: isoVersParis(c.resolves_at),
              pointsExact: c.points_exact,
              pointsResultat: c.points_outcome,
              pointsEcart: c.points_goal_diff,
              defaut11: c.default_score_enabled,
              phases: (c.competition?.stages ?? []).map((s) => ({ code: s.code, nom: s.name, coefficient: c.stage_multipliers[s.code] ?? 1 })),
            }}
          />
        </div>
      )}

      {termine ? null : (
        <div className="flex flex-col gap-3">
          <h2 className={classeSection}>Règlement</h2>
          <FormulaireReglement
            concours={c.id}
            texte={reglement?.body ?? modeleReglement(c.title, session.tenant.name, c.kind)}
            version={reglement?.version ?? null}
            ouvert={c.status === "ouvert"}
          />
        </div>
      )}

      <div className="flex flex-col gap-3" data-testid="bloc-questions">
        <h2 className={classeSection}>Questions, participants et ligues</h2>
        <p className="text-sm text-kl-text-2">
          {actives.length} question{actives.length > 1 ? "s" : ""}
          {annulees > 0 ? ` (et ${annulees} annulée${annulees > 1 ? "s" : ""})` : ""}
          {aResoudre > 0 ? ` · ${aResoudre} en attente de la bonne réponse` : ""} · {inscrits} participant{inscrits > 1 ? "s" : ""}
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Link href={`/pronos/admin/${c.id}/questions`} className={classeBoutonSecondaire}>Gérer les questions</Link>
          <Link href={`/pronos/admin/${c.id}/participants`} className={classeBoutonSecondaire}>Participants</Link>
          <Link href={`/pronos/admin/${c.id}/ligues`} className={classeBoutonSecondaire}>Ligues</Link>
        </div>
      </div>

      <Link href="/pronos/admin" className={classeBoutonSecondaire}>Retour aux concours</Link>
    </section>
  );
}

function Condition({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2" data-testid={ok ? "condition-ok" : "condition-manquante"}>
      {ok ? <Check className="size-4 text-kl-accent-text" aria-hidden /> : <X className="size-4 text-kl-danger" aria-hidden />}
      <span className={ok ? "" : "text-kl-text-2"}>{children}</span>
    </li>
  );
}
