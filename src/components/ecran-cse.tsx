import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { accentCse } from "@/lib/accent";
import { brandColor } from "@/lib/auth-rules";
import { PRODUIT } from "@/lib/produit";
import { cn } from "@/lib/utils";

/**
 * Mise en page des écrans de la plateforme aux couleurs du CSE, thème clair « menthe » (D1,
 * après « L'écrin » de Kollex, T6e) : la couleur du CSE (branding.couleur) reste l'accent,
 * calculé pour le thème clair (src/lib/accent.ts) et injecté en style. Le HUB reste neutre :
 * sa menthe ne sert qu'à son cadre (marque, décor).
 * En-tête : marque provisoire et nom du produit. Puis le nom du CSE et le contenu, dans une
 * carte blanche (sauf `panneau={false}` : écrans pleine largeur comme le jeu Jargo).
 * `large` : sur grand écran (ordinateur), le contenu prend la largeur de l'en-tête au lieu
 * d'une colonne de téléphone (Jargo J2 : jeu au centre, panneaux sur les côtés).
 */
export function EcranCse({
  nom,
  branding,
  panneau = true,
  large = false,
  children,
}: {
  nom: string;
  branding?: unknown;
  panneau?: boolean;
  large?: boolean;
  children: ReactNode;
}) {
  return (
    <CadreHub branding={branding}>
      <EnTeteHub />
      <main className={cn("mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-5 py-8 sm:justify-center sm:px-8 sm:py-12", large && "lg:max-w-6xl")}>
        <div className="flex flex-col gap-2">
          <p className="font-display text-[22px] leading-[1.2] font-bold sm:text-[26px]" data-testid="nom-cse">{nom}</p>
          <span aria-hidden className="h-1 w-10 rounded-kl-pill bg-kl-accent" />
        </div>
        {panneau ? (
          <div className="flex flex-col gap-4 rounded-hub-card border border-hub-line bg-hub-surface p-5 shadow-hub sm:p-6">{children}</div>
        ) : (
          children
        )}
      </main>
    </CadreHub>
  );
}

/**
 * Conteneur de tout écran clair du HUB : tokens --hub-* et tons menthe des --kl-* ([data-hub]),
 * valeurs du thème clair pour les composants communs (data-theme), accent du CSE s'il est connu.
 */
export function CadreHub({ branding, className, children }: { branding?: unknown; className?: string; children: ReactNode }) {
  return (
    <div
      data-hub
      data-theme="light"
      data-accent
      style={styleAccent(branding, "clair")}
      className={cn("flex min-h-full flex-1 flex-col bg-hub-bg text-hub-text", className)}
    >
      {children}
    </div>
  );
}

/** Barre du haut commune : marque et nom du produit (lien vers l'accueil), puis `children` à droite. */
export function EnTeteHub({ lien = true, children }: { lien?: boolean; children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 border-b border-hub-line bg-hub-surface/85 backdrop-blur-md print:hidden">
      <div className="mx-auto flex min-h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:px-8">
        {lien ? <LienAccueil /> : <span className="flex items-center gap-2.5"><MarqueHub /><NomProduit /></span>}
        {children}
      </div>
    </header>
  );
}

/** Marque provisoire du HUB (nom et logo définitifs non choisis) : deux formes menthe. */
export function MarqueHub() {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className="size-8 shrink-0">
      <rect x="2" y="9" width="17" height="17" rx="5" className="fill-hub-mint" />
      <rect x="13" y="4" width="17" height="17" rx="5" className="fill-hub-mint-strong opacity-80" />
    </svg>
  );
}

/** Variables d'accent du CSE, à poser avec l'attribut `data-accent` (src/app/globals.css). */
export function styleAccent(branding: unknown, theme: "sombre" | "clair"): CSSProperties {
  return accentCse(brandColor(branding), theme) as CSSProperties;
}

/** Emplacement du nom du produit (nom définitif et logo non choisis : texte neutre). */
export function NomProduit() {
  return (
    <span className="font-display text-[22px] leading-none font-extrabold tracking-[-0.02em]" data-testid="nom-produit">
      {PRODUIT}
    </span>
  );
}

/** Nom du produit cliquable : renvoie à l'accueil du CSE (même sous-domaine). */
export function LienAccueil() {
  return (
    <Link
      href="/"
      aria-label={`${PRODUIT}, accueil du CSE`}
      data-testid="lien-accueil"
      className="flex items-center gap-2.5 rounded-kl-control outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-kl-focus"
    >
      <MarqueHub />
      <NomProduit />
    </Link>
  );
}

/** Bouton principal (un seul par écran) : fond accent, texte calculé, 52 px. */
export const classeBouton = cn(buttonVariants({ size: "lg" }), "w-full");
/** Bouton secondaire : bordure, fond transparent. */
export const classeBoutonSecondaire = cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full");
/** Bouton discret : texte seul (déconnexion…). */
export const classeBoutonDiscret = cn(buttonVariants({ variant: "ghost" }), "w-full");
/** Champ de saisie (même style que le composant Input de Kollex). */
export const classeChamp =
  "h-11 w-full min-w-0 rounded-kl-control border border-kl-line bg-kl-surface-2 px-3 py-2 text-base text-kl-text transition-colors outline-none placeholder:text-kl-muted focus-visible:border-kl-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus aria-invalid:border-kl-danger [[data-theme=light]_&]:bg-kl-surface";
/** Titre de section (SectionTitle de Kollex, taille d'un panneau). */
export const classeSection = "font-display text-[22px] leading-[1.2] font-bold text-kl-text";
/** Libellé de champ. */
export const classeLibelle = "text-sm font-medium text-kl-text-2";
/** Titre d'écran (ScreenTitle de Kollex, ramené à 30 px dans un panneau). */
export const classeTitre = "font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] text-kl-text";

export function Message({ type = "info", children }: { type?: "info" | "erreur"; children: ReactNode }) {
  return (
    <p
      role={type === "erreur" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm leading-normal",
        type === "erreur" ? "text-kl-danger" : "text-kl-text-2",
      )}
    >
      {type === "erreur" ? <CircleAlert aria-hidden className="mt-px size-4 shrink-0" /> : null}
      <span>{children}</span>
    </p>
  );
}
