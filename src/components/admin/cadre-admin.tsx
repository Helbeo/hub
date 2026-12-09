// Cadre de l'administration (T5c, repris en P5a pour les concours PRONOS) : thème clair
// (tons menthe de la DA D1 : [data-hub]),
// accent du CSE calculé pour ce thème (T6e), en-tête « Administration » et navigation.
// Composant serveur sans contrôle : chaque layout appelant vérifie d'abord le rôle.
// Chaque lien porte data-visite = son adresse : cible de la visite guidée (migration 24).
import Link from "next/link";
import { LienAccueil, styleAccent } from "@/components/ecran-cse";

export type LienNav = { href: string; libelle: string };

export function CadreAdmin({
  nom,
  branding,
  liens,
  fin,
  children,
}: {
  nom: string;
  branding: unknown;
  liens: readonly LienNav[];
  /** Élément ajouté après les liens (ex. bouton de déconnexion de la plateforme). */
  fin?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div data-hub data-theme="light" data-accent style={styleAccent(branding, "clair")} className="flex min-h-full flex-1 flex-col bg-kl-bg text-kl-text">
      <header className="border-b border-kl-line bg-kl-nav print:hidden">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3 sm:px-8">
          <div className="flex min-w-0 items-baseline gap-3">
            <LienAccueil />
            <span className="flex min-w-0 flex-col">
              <span className="text-[13px] leading-[1.4] font-semibold tracking-[0.14em] text-kl-muted uppercase">Administration</span>
              <span className="truncate font-semibold" data-testid="nom-cse">{nom}</span>
            </span>
          </div>
          <nav className="flex flex-wrap items-center gap-1 text-sm font-medium">
            {liens.map((l) => (
              <Link key={l.href} href={l.href} className={LIEN_NAV} data-visite={l.href}>{l.libelle}</Link>
            ))}
            {fin}
          </nav>
        </div>
        <span aria-hidden className="block h-1 w-full bg-kl-accent" />
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 py-6 sm:px-8 print:m-0 print:block print:max-w-none print:p-0">{children}</main>
    </div>
  );
}

const LIEN_NAV =
  "inline-flex min-h-11 items-center rounded-kl-control px-3 text-kl-text-2 underline-offset-4 hover:bg-kl-surface-2 hover:text-kl-text hover:underline";
