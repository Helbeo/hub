// /admin/elus (migrations 29 et 30) : élus du CSE (par mandat), commissions, élections et
// contact du CSE.
// Rubrique non activée → introuvable. Lecture sous RLS, filtrée sur le CSE ; tout le
// contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Plus } from "lucide-react";
import { FormulaireContact } from "@/components/admin/elus-admin";
import { AvatarElu } from "@/components/elus/carte-elu";
import { classeBouton, classeSection, classeTitre } from "@/components/ecran-cse";
import { classePetitBouton } from "@/components/admin/commun";
import { commissionsDuCse, contactDuCse, electionsDuCse, elusDuCse, rubriqueActive } from "@/lib/elus";
import { dateCourte } from "@/lib/elections-regles";
import { libelleMandat, parMandat } from "@/lib/elus-regles";
import { motsClient } from "@/lib/clients-regles";
import { exigerAdmin } from "@/lib/espace-admin";
import { cn } from "@/lib/utils";
import { Squelette } from "@/components/squelette";

export default function PageElusAdmin() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

const classeLigne =
  "flex items-center gap-4 p-4 outline-none hover:bg-kl-surface-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-kl-focus";

async function Contenu() {
  const session = await exigerAdmin();
  if (!(await rubriqueActive())) notFound();
  const mots = motsClient(session.tenant.kind);
  const [elus, commissions, contact, elections] = await Promise.all([
    elusDuCse(session),
    commissionsDuCse(session),
    contactDuCse(session),
    electionsDuCse(session),
  ]);
  const noms = new Map(elus.map((e) => [e.id, e.full_name]));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className={classeTitre}>Élus</h1>
        <Link href="/admin/elus/nouveau" className={cn(classeBouton, "w-auto px-6")}>
          <Plus aria-hidden className="size-5" />
          Nouvel élu
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Les élus, les commissions, les élections et le contact saisis ici s&apos;affichent dans « Vos élus », depuis la section « Votre {mots.nom} » de
        l&apos;accueil. Seuls les salariés connectés les voient.
      </p>

      <section className="flex flex-col gap-3">
        <h2 className={classeSection}>Élus</h2>
        {elus.length === 0 ? (
          <p className="rounded-kl-panel bg-kl-surface p-4 text-sm text-kl-text-2">Aucun élu pour le moment.</p>
        ) : (
          parMandat(elus).map((g) => (
            <div key={g.code} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-kl-text-2">{g.libelle}</h3>
              <ul className="flex flex-col divide-y divide-kl-line rounded-kl-panel bg-kl-surface" data-testid="elus-admin">
                {g.elus.map((e) => (
                  <li key={e.id}>
                    <Link href={`/admin/elus/${e.id}`} className={classeLigne} data-testid="elu-admin">
                      <AvatarElu nom={e.full_name} photoUrl={e.photoUrl} className="size-10 text-sm" />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate font-medium">{e.full_name}</span>
                        <span className="text-[13px] text-kl-muted">
                          {[e.office, libelleMandat(e.mandate), e.college].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <ChevronRight aria-hidden className="size-5 shrink-0 text-kl-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={classeSection}>Commissions</h2>
          <Link href="/admin/elus/commissions/nouvelle" className={classePetitBouton}>
            <Plus aria-hidden className="size-4" />
            Nouvelle commission
          </Link>
        </div>
        {commissions.length === 0 ? (
          <p className="rounded-kl-panel bg-kl-surface p-4 text-sm text-kl-text-2">Aucune commission pour le moment.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-kl-line rounded-kl-panel bg-kl-surface" data-testid="commissions-admin">
            {commissions.map((c) => (
              <li key={c.id}>
                <Link href={`/admin/elus/commissions/${c.id}`} className={classeLigne} data-testid="commission-admin">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate font-medium">{c.name}</span>
                    <span className="text-[13px] text-kl-muted">
                      {[
                        `${c.membres.length} membre${c.membres.length > 1 ? "s" : ""}`,
                        c.president ? `présidence : ${noms.get(c.president) ?? "?"}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-kl-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={classeSection}>Élections</h2>
          <Link href="/admin/elus/elections/nouvelle" className={classePetitBouton}>
            <Plus aria-hidden className="size-4" />
            Nouvelle élection
          </Link>
        </div>
        <p className="text-sm text-kl-text-2">
          Une élection reste affichée aux salariés jusqu&apos;à 30 jours après son dernier tour.
        </p>
        {elections.length === 0 ? (
          <p className="rounded-kl-panel bg-kl-surface p-4 text-sm text-kl-text-2">Aucune élection pour le moment.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-kl-line rounded-kl-panel bg-kl-surface" data-testid="elections-admin">
            {elections.map((e) => (
              <li key={e.id}>
                <Link href={`/admin/elus/elections/${e.id}`} className={classeLigne} data-testid="election-admin">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate font-medium">{e.title}</span>
                    <span className="text-[13px] text-kl-muted">
                      {[
                        `${e.second_round ? "1er tour" : "Scrutin"} le ${dateCourte(e.first_round)}`,
                        e.second_round ? `2nd tour le ${dateCourte(e.second_round)}` : null,
                        `${e.listes.length} liste${e.listes.length > 1 ? "s" : ""}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-kl-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <FormulaireContact contact={contact} titre={`Contacter ${mots.le}`} />
    </>
  );
}
