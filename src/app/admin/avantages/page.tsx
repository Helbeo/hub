// /admin/avantages (migration 26) : avantages du CSE (valables puis expirés), création et
// gestion de chacun. Brique non activée → introuvable. Lecture sous RLS, filtrée sur le CSE ;
// tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Plus } from "lucide-react";
import { classeBouton, classeSection, classeTitre } from "@/components/ecran-cse";
import { briqueActive, tousLesAvantages } from "@/lib/avantages";
import { estValable, libelleCategorie, phraseFin, type Avantage } from "@/lib/avantages-regles";
import { exigerAdmin } from "@/lib/espace-admin";
import { aujourdhuiParis } from "@/lib/invitations";
import { cn } from "@/lib/utils";
import { Squelette } from "@/components/squelette";

export default function PageAvantagesAdmin() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  const session = await exigerAdmin();
  if (!(await briqueActive())) notFound();
  const avantages = await tousLesAvantages(session);
  const aujourdhui = aujourdhuiParis(new Date());
  const valables = avantages.filter((a) => estValable(a, aujourdhui));
  const expires = avantages.filter((a) => !estValable(a, aujourdhui));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className={classeTitre}>Avantages</h1>
        <Link href="/admin/avantages/nouveau" className={cn(classeBouton, "w-auto px-6")}>
          <Plus aria-hidden className="size-5" />
          Nouvel avantage
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Réductions, billetterie, bons plans : les avantages publiés ici s&apos;affichent dans « Mes avantages », sur l&apos;accueil, à part des
        applications. Un avantage dont la date de fin est passée n&apos;est plus montré aux salariés.
      </p>
      <Liste titre="Publiés" avantages={valables} vide="Aucun avantage publié." />
      {expires.length > 0 ? <Liste titre="Expirés" avantages={expires} vide="" /> : null}
    </>
  );
}

function Liste({ titre, avantages, vide }: { titre: string; avantages: Avantage[]; vide: string }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className={classeSection}>{titre}</h2>
      {avantages.length === 0 ? (
        <p className="rounded-kl-panel bg-kl-surface p-4 text-sm text-kl-text-2">{vide}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-kl-line rounded-kl-panel bg-kl-surface" data-testid="avantages-admin">
          {avantages.map((a) => (
            <li key={a.id}>
              <Link
                href={`/admin/avantages/${a.id}`}
                className="flex items-center gap-4 p-4 outline-none hover:bg-kl-surface-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-kl-focus"
                data-testid="avantage-admin"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-medium">{a.title}</span>
                  <span className="text-[13px] text-kl-muted">
                    {[libelleCategorie(a.category), a.promo_code ? `code ${a.promo_code}` : null, phraseFin(a.valid_until)].filter(Boolean).join(" · ")}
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
