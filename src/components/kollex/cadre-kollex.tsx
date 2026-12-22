import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { CadreHub } from "@/components/ecran-cse";
import { NavKollex } from "@/components/kollex/nav-kollex";
import { T } from "@/lib/kollex/textes";
import { cn } from "@/lib/utils";

/**
 * Cadre des écrans joueur de Kollex (K4a), DA « Écrin clair » (maquettes validées le
 * 13/12/2026) : cadre clair du HUB (menthe très clair, accent du CSE pour le bouton principal),
 * tokens du jeu sous [data-module="kollex"], halo or léger en haut. En-tête : retour à l'accueil
 * du HUB, nom du CSE et « Kollex ». Navigation du jeu : barre en bas sur téléphone, menu dans
 * l'en-tête sur ordinateur (comme Kollex).
 */
export function CadreKollex({
  nomCse,
  branding,
  navigation = true,
  echanges = null,
  droite,
  children,
}: {
  nomCse: string;
  branding?: unknown;
  /** Jeu lancé : menu du jeu. Écran d'attente : pas de menu. */
  navigation?: boolean;
  /** Échanges ouverts dans le CSE : nombre d'offres reçues en attente (null : onglet masqué). */
  echanges?: { count: number } | null;
  /** Boutons à droite de l'en-tête (cloche des notifications, K4b). */
  droite?: ReactNode;
  children: ReactNode;
}) {
  return (
    <CadreHub branding={branding}>
      <div data-module="kollex" className="kl-ambient flex min-h-full flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-hub-line bg-hub-surface/85 backdrop-blur-md">
          <div className="mx-auto flex min-h-14 w-full max-w-6xl items-center gap-2 px-3 py-2 sm:px-6 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:gap-6">
            <div className="flex min-w-0 items-center gap-1">
              <Link
                href="/"
                aria-label="Retour à l'accueil du CSE"
                data-testid="retour-hub"
                className="grid size-11 shrink-0 place-items-center rounded-kl-control text-kl-text-2 hover:bg-kl-surface-2"
              >
                <ChevronLeft className="size-5" aria-hidden />
              </Link>
              <Link href="/kollex" className="flex min-w-0 flex-col rounded-kl-control" aria-label={T.nav.retourAccueil(T.produit)} data-testid="home-logo">
                <span className="truncate text-[12px] text-kl-muted" data-testid="nom-cse">{nomCse}</span>
                <span className="font-display text-[17px] leading-[1.1] font-bold text-kl-text">{T.produit}</span>
              </Link>
            </div>
            {navigation ? (
              <div className="hidden lg:col-start-2 lg:block">
                <NavKollex variant="top" trades={echanges} />
              </div>
            ) : null}
            {droite ? <div className="ml-auto flex shrink-0 items-center gap-1 lg:col-start-3 lg:justify-self-end">{droite}</div> : null}
          </div>
        </header>
        <main
          className={cn(
            "mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-5 py-6 sm:px-8 lg:max-w-6xl lg:py-8",
            navigation && "pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-8",
          )}
        >
          {children}
        </main>
        {navigation ? <NavKollex trades={echanges} /> : null}
      </div>
    </CadreHub>
  );
}
