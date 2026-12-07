import type { ReactNode } from "react";
import Link from "next/link";
import { LogOut, Settings } from "lucide-react";
import { seDeconnecter } from "@/app/actions";
import { NomProduit, styleAccent } from "@/components/ecran-cse";
import { roleLabel } from "@/lib/auth-rules";
import { PRODUIT } from "@/lib/produit";

/**
 * Cadre de l'accueil du HUB (refonte D1) : thème clair « menthe », la porte d'entrée de
 * l'écosystème. Le HUB reste neutre : sa menthe ne sert qu'à son cadre (marque, décor,
 * avatar) ; la couleur du CSE reste l'accent (bouton principal, focus, trait sous le nom) ;
 * chaque application garde sa couleur (charte-applications.tsx).
 * Tokens : --hub-* et --mod-* (src/styles/design-tokens.css). `data-theme="light"` donne aux
 * composants communs (boutons, encadrés) les valeurs du thème clair.
 */
export function EcranHub({
  branding,
  compte,
  children,
}: {
  branding?: unknown;
  compte?: { nom: string; role: string; admin: boolean };
  children: ReactNode;
}) {
  return (
    <div
      data-hub
      data-theme="light"
      data-accent
      style={styleAccent(branding, "clair")}
      className="flex min-h-full flex-1 flex-col bg-hub-bg text-hub-text"
    >
      <header className="sticky top-0 z-10 border-b border-hub-line bg-hub-surface/85 backdrop-blur-md">
        <div className="mx-auto flex min-h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:px-8">
          <Link
            href="/"
            aria-label={`${PRODUIT}, accueil du CSE`}
            data-testid="lien-accueil"
            className="flex items-center gap-2.5 rounded-kl-control outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-kl-focus"
          >
            <MarqueHub />
            <NomProduit />
          </Link>
          {compte ? <BarreCompte {...compte} /> : null}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-6 sm:gap-10 sm:px-8 sm:py-10">{children}</main>
      <footer className="mx-auto w-full max-w-6xl px-4 pb-8 text-xs text-hub-muted sm:px-8">
        {PRODUIT} · la porte d&apos;entrée des applications de votre CSE.
      </footer>
    </div>
  );
}

/** Marque provisoire du HUB (nom et logo définitifs non choisis) : deux formes menthe. */
function MarqueHub() {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className="size-8 shrink-0">
      <rect x="2" y="9" width="17" height="17" rx="5" className="fill-hub-mint" />
      <rect x="13" y="4" width="17" height="17" rx="5" className="fill-hub-mint-strong opacity-80" />
    </svg>
  );
}

/** Personne connectée (nom, rôle), administration (admins) et déconnexion. */
function BarreCompte({ nom, role, admin }: { nom: string; role: string; admin: boolean }) {
  const classeIcone =
    "inline-flex h-10 items-center justify-center gap-2 rounded-kl-pill px-3 text-sm font-medium text-hub-text-2 transition-colors hover:bg-hub-surface-2 hover:text-hub-text";
  return (
    <div className="flex min-w-0 items-center gap-1 sm:gap-2">
      {admin ? (
        <Link href="/admin/invitations" className={classeIcone}>
          <Settings aria-hidden className="size-[18px]" />
          <span className="sr-only sm:not-sr-only">Administration</span>
        </Link>
      ) : null}
      <div className="flex min-w-0 items-center gap-2.5 rounded-kl-pill py-1 pr-1 pl-1 sm:pr-3">
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-hub-mint-soft text-sm font-semibold text-hub-mint-text"
        >
          {initiales(nom)}
        </span>
        {/* Texte lu d'un bloc : « Connecté : <nom> (<rôle>) » (tests e2e et lecteurs d'écran). */}
        <p className="flex min-w-0 flex-col text-sm leading-tight" data-testid="connecte">
          <span className="sr-only">Connecté : </span>
          <strong className="truncate font-semibold text-hub-text">{nom}</strong>
          <span className="sr-only"> (</span>
          <span className="text-xs text-hub-muted">{roleLabel(role)}</span>
          <span className="sr-only">)</span>
        </p>
      </div>
      <form action={seDeconnecter}>
        <button type="submit" className={classeIcone}>
          <LogOut aria-hidden className="size-[18px]" />
          <span className="sr-only md:not-sr-only">Me déconnecter</span>
        </button>
      </form>
    </div>
  );
}

/** Initiales du nom affiché (deux au plus) : « Lucas Bozonnet » → « LB ». */
export function initiales(nom: string): string {
  return nom
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((mot) => mot[0]!.toLocaleUpperCase("fr"))
    .join("");
}

/** Bandeau d'accueil : nom du CSE (titre de la page), trait à sa couleur, phrase, décor menthe. */
export function BandeauHub({ titre, cse, texte, children }: { titre: string; cse: string; texte: string; children?: ReactNode }) {
  return (
    <section className="relative overflow-hidden rounded-hub-card border border-hub-line bg-hub-surface p-6 shadow-hub sm:p-10">
      <DecorMenthe />
      <div className="relative flex max-w-xl flex-col gap-3">
        <h1
          className="font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] text-hub-text sm:text-[40px]"
          data-cse={cse}
        >
          {titre}
        </h1>
        <span aria-hidden className="h-1 w-10 rounded-kl-pill bg-kl-accent" />
        <p className="text-base text-hub-text-2 sm:text-lg">{texte}</p>
        {children}
      </div>
    </section>
  );
}

/** Formes menthe du bandeau (décor, comme les maquettes). Masquées aux lecteurs d'écran. */
function DecorMenthe() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 hidden w-1/2 sm:block">
      <div className="absolute -top-24 right-40 h-80 w-24 rotate-[35deg] rounded-[32px] bg-hub-mint-soft" />
      <div className="absolute -top-10 right-14 h-80 w-28 rotate-[35deg] rounded-[36px] bg-hub-mint-soft-2 opacity-80" />
      <div className="absolute top-16 -right-10 h-72 w-24 rotate-[35deg] rounded-[32px] bg-hub-mint opacity-30" />
    </div>
  );
}
