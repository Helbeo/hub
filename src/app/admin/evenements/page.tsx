// /admin/evenements (migration 20) : événements du CSE, à venir puis passés, avec l'état
// des inscriptions et le nombre d'inscrits ; création et gestion de chacun.
// Lecture sous RLS, filtrée sur le CSE ; tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { CalendarPlus, ChevronRight } from "lucide-react";
import { classeBouton, classeSection, classeTitre } from "@/components/ecran-cse";
import { exigerAdmin } from "@/lib/espace-admin";
import { evenementsAdmin, type EvenementAdmin } from "@/lib/evenements";
import { dateEvenement, pastilleDate, phraseInscrits } from "@/lib/evenements-regles";
import { cn } from "@/lib/utils";
import { Squelette } from "@/components/squelette";

export default function PageEvenements() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  const session = await exigerAdmin();
  const evenements = await evenementsAdmin(session);
  const maintenant = new Date().toISOString();
  const aVenir = evenements.filter((e) => e.starts_at >= maintenant);
  const passes = evenements.filter((e) => e.starts_at < maintenant).reverse();

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className={classeTitre}>Événements</h1>
        <Link href="/admin/evenements/nouveau" className={cn(classeBouton, "w-auto px-6")}>
          <CalendarPlus aria-hidden className="size-5" />
          Nouvel événement
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Les événements à venir s&apos;affichent sur l&apos;accueil du CSE. Si vous ouvrez les inscriptions, les salariés s&apos;inscrivent en un
        clic et vous retrouvez ici la liste des inscrits.
      </p>
      <Liste titre="À venir" evenements={aVenir} vide="Aucun événement à venir." />
      {passes.length > 0 ? <Liste titre="Passés" evenements={passes} vide="" /> : null}
    </>
  );
}

function Liste({ titre, evenements, vide }: { titre: string; evenements: EvenementAdmin[]; vide: string }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className={classeSection}>{titre}</h2>
      {evenements.length === 0 ? (
        <p className="rounded-kl-panel bg-kl-surface p-4 text-sm text-kl-text-2">{vide}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-kl-line rounded-kl-panel bg-kl-surface" data-testid="evenements-admin">
          {evenements.map((e) => {
            const { jour, mois } = pastilleDate(e.starts_at);
            return (
              <li key={e.id}>
                <Link
                  href={`/admin/evenements/${e.id}`}
                  className="flex items-center gap-4 p-4 outline-none hover:bg-kl-surface-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-kl-focus"
                  data-testid="evenement-admin"
                >
                  <span aria-hidden className="flex size-12 shrink-0 flex-col items-center justify-center rounded-kl-control bg-kl-surface-2 leading-none">
                    <span className="font-display text-lg font-bold">{jour}</span>
                    <span className="text-[11px] text-kl-muted uppercase">{mois}</span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate font-medium">{e.title}</span>
                    <span className="text-[13px] text-kl-muted">
                      {dateEvenement(e.starts_at)} · {e.location}
                    </span>
                    <span className="text-[13px] text-kl-text-2" data-testid="etat-inscriptions">
                      {e.registrations_open ? `Inscriptions ouvertes · ${phraseInscrits(e.inscrits)}` : e.inscrits > 0 ? `Inscriptions fermées · ${phraseInscrits(e.inscrits)}` : "Sans inscription"}
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-kl-muted" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
