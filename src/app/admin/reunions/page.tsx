// /admin/reunions (migration 33) : comptes rendus du CSE (le plus récent d'abord), avec un
// lien pour en publier un nouveau. Rubrique non activée → introuvable. Lecture sous RLS,
// filtrée sur le CSE ; tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Plus } from "lucide-react";
import { classeBouton, classeTitre } from "@/components/ecran-cse";
import { comptesRendusDuCse, rubriqueActive } from "@/lib/reunions";
import { dateCourte } from "@/lib/elections-regles";
import { TYPES_REUNION } from "@/lib/reunions-regles";
import { motsClient } from "@/lib/clients-regles";
import { exigerAdmin } from "@/lib/espace-admin";
import { cn } from "@/lib/utils";
import { Squelette } from "@/components/squelette";

export default function PageComptesRendusAdmin() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  const session = await exigerAdmin();
  if (!(await rubriqueActive())) notFound();
  const mots = motsClient(session.tenant.kind);
  const liste = await comptesRendusDuCse(session);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className={classeTitre}>Comptes rendus</h1>
        <Link href="/admin/reunions/nouveau" className={cn(classeBouton, "w-auto px-6")}>
          <Plus aria-hidden className="size-5" />
          Nouveau compte rendu
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Les comptes rendus publiés ici s&apos;affichent dans « Comptes rendus », depuis la section « Votre {mots.nom} » de l&apos;accueil. Seuls les
        salariés connectés les voient. Joignez le PDF signé, un résumé, ou les deux : les salariés peuvent chercher dans les titres et les résumés.
      </p>
      {liste.length === 0 ? (
        <p className="rounded-kl-panel bg-kl-surface p-4 text-sm text-kl-text-2">Aucun compte rendu pour le moment.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-kl-line rounded-kl-panel bg-kl-surface" data-testid="comptes-rendus-admin">
          {liste.map((c) => (
            <li key={c.id}>
              <Link
                href={`/admin/reunions/${c.id}`}
                className="flex items-center gap-4 p-4 outline-none hover:bg-kl-surface-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-kl-focus"
                data-testid="compte-rendu-admin"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-medium">{c.title}</span>
                  <span className="text-[13px] text-kl-muted">
                    {[dateCourte(c.meeting_date), TYPES_REUNION[c.kind], c.file_path ? "PDF" : null, c.summary ? "résumé" : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-kl-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
