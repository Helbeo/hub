// Silhouettes affichées pendant le chargement d'une page (reprise de PageSkeleton de Kollex,
// retouche 10, option A) : la forme de la page apparaît tout de suite, à la place du mot
// « Chargement… », puis le contenu la remplace. Thème clair « menthe » (D1) : le HUB reste
// neutre, la menthe ne sert qu'à son cadre (marque de l'en-tête) ; les blocs sont gris clair.
// Purement décoratif : le texte « Chargement… » reste annoncé aux lecteurs d'écran.
// Mêmes largeurs que les écrans (EcranHub, EcranCse, CadreAdmin) pour que rien ne saute.
// Le CSE n'est pas encore lu : ni son nom ni sa couleur (accent neutre).
import type { ReactNode } from "react";
import { CadreHub, EnTeteHub, MarqueHub, NomProduit } from "@/components/ecran-cse";
import { cn } from "@/lib/utils";

/** Bloc gris qui « respire » doucement (désactivé si l'appareil réduit les animations). */
function Os({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-kl-panel bg-hub-line", className)} />;
}

/** Zone annoncée « Chargement… » (role="status"), repérable par les tests (data-testid). */
function Statut({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div role="status" className={cn("squelette-differe", className)} data-testid="squelette">
      <span className="sr-only">Chargement…</span>
      {children}
    </div>
  );
}

const TITRE = "h-9 w-56 rounded-kl-control";
const PANNEAU = "rounded-hub-card border border-hub-line bg-hub-surface shadow-hub";

/** Forme du contenu d'une page, dans un cadre déjà affiché (`jeu` : grille et clavier de
 * JARGO ; `kollex` : accueil de KOLLEX, paquet scellé et quêtes). */
export type FormeSquelette = "liste" | "formulaire" | "jeu" | "kollex";

function Formes({ forme }: { forme: FormeSquelette }) {
  if (forme === "formulaire") {
    return (
      <>
        <Os className={TITRE} />
        <div className="flex flex-col gap-2">
          <Os className="h-4 w-full rounded-kl-control" />
          <Os className="h-4 w-2/3 rounded-kl-control" />
        </div>
        <Os className="h-4 w-28 rounded-kl-control" />
        <Os className="h-11 rounded-kl-control" />
        <Os className="h-[52px] rounded-kl-control" />
      </>
    );
  }
  if (forme === "kollex") {
    // Accueil de KOLLEX : salutation, titre, paquet scellé, bouton, panneau des quêtes.
    return (
      <>
        <div className="flex flex-col gap-2">
          <Os className="h-4 w-40 rounded-kl-control" />
          <Os className="h-8 w-64 rounded-kl-control" />
        </div>
        <Os className="mx-auto aspect-[5/7] w-44 rounded-[14px]" />
        <Os className="mx-auto h-11 w-48 rounded-kl-pill" />
        <div className={cn(PANNEAU, "flex flex-col gap-3 p-5")}>
          <Os className="h-4 w-28 rounded-kl-control" />
          {Array.from({ length: 3 }, (_, i) => (
            <Os key={i} className="h-6 w-full rounded-kl-control" />
          ))}
        </div>
      </>
    );
  }
  if (forme === "jeu") {
    return (
      <>
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-2">
            <Os className="h-9 w-36 rounded-kl-control" />
            <Os className="h-4 w-28 rounded-kl-control" />
          </div>
          <div className="flex gap-1">
            <Os className="size-10 rounded-kl-control" />
            <Os className="size-10 rounded-kl-control" />
          </div>
        </div>
        <div className="mx-auto grid w-full max-w-[19rem] grid-cols-5 gap-1.5">
          {Array.from({ length: 30 }, (_, i) => (
            <Os key={i} className="aspect-square rounded-kl-control" />
          ))}
        </div>
        <div className="min-h-11" />
        <div className="flex flex-col gap-1.5">
          {[10, 10, 8].map((n, i) => (
            <div key={i} className="flex justify-center gap-1">
              {Array.from({ length: n }, (_, j) => (
                <Os key={j} className="h-[52px] flex-1 rounded-[8px]" />
              ))}
            </div>
          ))}
        </div>
      </>
    );
  }
  return (
    <>
      <Os className={TITRE} />
      <Os className="h-16" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }, (_, i) => (
          <Os key={i} className="h-14" />
        ))}
      </div>
    </>
  );
}

/** Silhouette du contenu d'une page (repli d'un Suspense placé dans un cadre déjà affiché). */
export function Squelette({ forme = "liste" }: { forme?: FormeSquelette }) {
  return (
    <Statut className={cn("flex w-full flex-col", forme === "jeu" || forme === "kollex" ? "gap-5" : "gap-4")}>
      <Formes forme={forme} />
    </Statut>
  );
}

/**
 * Silhouette d'un écran entier, cadre compris (repli d'un Suspense placé avant le cadre :
 * gardes des layouts, pages qui lisent la session). Fond clair sur toute la hauteur.
 * - `accueil` : accueil du CSE (bandeau, cartes des applications) ;
 * - `cse` : écran aux couleurs du CSE (nom, puis carte blanche, sauf formes `jeu` et `kollex`) ;
 * - `admin` : administration (en-tête, navigation, liste).
 */
export function EcranChargement({
  ecran,
  forme = "liste",
  large = false,
}: {
  ecran: "accueil" | "cse" | "admin";
  forme?: FormeSquelette;
  /** Écran `large` d'EcranCse (ordinateur) : même largeur que la page attendue. */
  large?: boolean;
}) {
  if (ecran === "admin") {
    return (
      <CadreHub>
        <header className="border-b border-kl-line bg-kl-nav">
          <div className="mx-auto flex min-h-[70px] w-full max-w-3xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3 sm:px-8">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-2.5">
                <MarqueHub />
                <NomProduit />
              </span>
              <div className="flex flex-col gap-1.5">
                <Os className="h-3 w-28 rounded-kl-control" />
                <Os className="h-4 w-36 rounded-kl-control" />
              </div>
            </div>
            <div className="flex gap-2">
              <Os className="h-9 w-24 rounded-kl-control" />
              <Os className="h-9 w-24 rounded-kl-control" />
              <Os className="hidden h-9 w-20 rounded-kl-control sm:block" />
            </div>
          </div>
          <span aria-hidden className="block h-1 w-full bg-kl-line" />
        </header>
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 py-6 sm:px-8">
          <Squelette forme={forme} />
        </main>
      </CadreHub>
    );
  }

  return (
    <CadreHub>
      <EnTeteHub lien={false} />
      {ecran === "accueil" ? (
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-6 sm:gap-10 sm:px-8 sm:py-10">
          <Statut className="flex flex-col gap-8 sm:gap-10">
            <div className={cn(PANNEAU, "flex flex-col gap-3 p-6 sm:p-10")}>
              <Os className="h-9 w-64 rounded-kl-control sm:h-11 sm:w-80" />
              <Os className="h-1 w-10 rounded-kl-pill" />
              <Os className="h-5 w-full max-w-xl rounded-kl-control" />
              <Os className="h-5 w-2/3 max-w-md rounded-kl-control" />
            </div>
            <div className="flex flex-col gap-4">
              <Os className="h-7 w-48 rounded-kl-control" />
              <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                {Array.from({ length: 3 }, (_, i) => (
                  <div key={i} className={cn(PANNEAU, "flex items-center gap-4 p-4 sm:p-5")}>
                    <Os className="size-14 shrink-0 rounded-2xl" />
                    <div className="flex flex-1 flex-col gap-2">
                      <Os className="h-5 w-24 rounded-kl-control" />
                      <Os className="h-4 w-full rounded-kl-control" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Statut>
        </main>
      ) : (
        <main className={cn("mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-5 py-8 sm:justify-center sm:px-8 sm:py-12", large && "lg:max-w-6xl")}>
          <Statut className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <Os className="h-7 w-48 rounded-kl-control sm:h-8" />
              <Os className="h-1 w-10 rounded-kl-pill" />
            </div>
            {forme === "jeu" || forme === "kollex" ? (
              <div className="flex flex-col gap-5">
                <Formes forme={forme} />
              </div>
            ) : (
              <div className={cn(PANNEAU, "flex flex-col gap-4 p-5 sm:p-6")}>
                <Formes forme={forme} />
              </div>
            )}
          </Statut>
        </main>
      )}
    </CadreHub>
  );
}
