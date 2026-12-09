// /sondages/admin (migration 28) : sondages du CSE pour ses admins, ouverts puis clos,
// avec le nombre de votants ; création et gestion de chacun.
// Garde du module puis rôle admin (sinon « introuvable ») ; lecture par get_polls.
import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { classeBouton, classeSection, classeTitre } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";
import { exigerAdminSondages, lireLesSondages } from "@/lib/sondages";
import { LIBELLES_RESULTATS, phraseEtat, phraseVotants, type Sondage } from "@/lib/sondages-regles";
import { cn } from "@/lib/utils";
import { Squelette } from "@/components/squelette";

export default function PageAdminSondages() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  exigerAdminSondages(await exigerModule("sondages"));
  const sondages = await lireLesSondages();
  const ouverts = sondages.filter((s) => s.open);
  const clos = sondages.filter((s) => !s.open);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className={classeTitre}>Sondages</h1>
        <Link href="/sondages/admin/nouveau" className={cn(classeBouton, "w-auto px-6")}>
          <Plus aria-hidden className="size-5" />
          Nouveau sondage
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Demandez l&apos;avis des salariés : choix de la sortie, du cadeau de Noël, d&apos;un thème… Ils votent depuis l&apos;application
        Sondages. Le vote est secret : vous voyez les résultats, jamais qui a voté quoi.
      </p>
      <Liste titre="En cours" sondages={ouverts} vide="Aucun sondage en cours." />
      {clos.length > 0 ? <Liste titre="Terminés" sondages={clos} vide="" /> : null}
    </>
  );
}

function Liste({ titre, sondages, vide }: { titre: string; sondages: Sondage[]; vide: string }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className={classeSection}>{titre}</h2>
      {sondages.length === 0 ? (
        <p className="rounded-kl-panel bg-kl-surface p-4 text-sm text-kl-text-2">{vide}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-kl-line rounded-kl-panel bg-kl-surface" data-testid="sondages-admin">
          {sondages.map((s) => (
            <li key={s.id}>
              <Link
                href={`/sondages/admin/${s.id}`}
                className="flex items-center gap-4 p-4 outline-none hover:bg-kl-surface-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-kl-focus"
                data-testid="sondage-admin"
              >
                <span aria-hidden className={cn("h-10 w-1 shrink-0 rounded-kl-pill", s.open ? "bg-mod-sondages-2" : "bg-kl-line-strong")} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-medium">{s.question}</span>
                  <span className="text-[13px] text-kl-muted" data-testid="etat-sondage-admin">
                    {phraseEtat(s)} · {phraseVotants(s.voters)}
                  </span>
                  <span className="text-[13px] text-kl-text-2">
                    {s.options.length} choix{s.multiple ? ", plusieurs réponses" : ""} · {LIBELLES_RESULTATS[s.results_visibility]}
                  </span>
                </span>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-kl-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
