// /admin/droits (migration 34) : fiches « Vos droits » du CSE, par thème, avec un lien pour
// en publier une nouvelle. Rubrique non activée → introuvable. Lecture sous RLS, filtrée
// sur le CSE ; tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Plus } from "lucide-react";
import { classeBouton, classeSection, classeTitre } from "@/components/ecran-cse";
import { fichesDuCse, rubriqueActive } from "@/lib/droits";
import { parTheme } from "@/lib/droits-regles";
import { motsClient } from "@/lib/clients-regles";
import { exigerAdmin } from "@/lib/espace-admin";
import { cn } from "@/lib/utils";
import { Squelette } from "@/components/squelette";

export default function PageDroitsAdmin() {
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
  const groupes = parTheme(await fichesDuCse(session));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className={classeTitre}>Vos droits</h1>
        <Link href="/admin/droits/nouvelle" className={cn(classeBouton, "w-auto px-6")}>
          <Plus aria-hidden className="size-5" />
          Nouvelle fiche
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Les fiches publiées ici s&apos;affichent dans « Vos droits », depuis la section « Votre {mots.nom} » de l&apos;accueil. Seuls les salariés
        connectés les voient. Une fiche est une question avec sa réponse, un document (accord d&apos;entreprise, notice de la mutuelle…), ou les deux.
      </p>
      {groupes.length === 0 ? (
        <p className="rounded-kl-panel bg-kl-surface p-4 text-sm text-kl-text-2">Aucune fiche pour le moment.</p>
      ) : (
        groupes.map((g) => (
          <section key={g.theme} className="flex flex-col gap-2">
            <h2 className={classeSection}>{g.libelle}</h2>
            <ul className="flex flex-col divide-y divide-kl-line rounded-kl-panel bg-kl-surface" data-testid="fiches-admin">
              {g.fiches.map((f) => (
                <li key={f.id}>
                  <Link
                    href={`/admin/droits/${f.id}`}
                    className="flex items-center gap-4 p-4 outline-none hover:bg-kl-surface-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-kl-focus"
                    data-testid="fiche-admin"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate font-medium">{f.title}</span>
                      <span className="text-[13px] text-kl-muted">{[f.body ? "réponse" : null, f.file_path ? "document PDF" : null].filter(Boolean).join(" · ")}</span>
                    </span>
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-kl-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  );
}
