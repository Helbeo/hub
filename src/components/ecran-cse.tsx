import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { accentCse } from "@/lib/accent";
import { brandColor } from "@/lib/auth-rules";
import { PRODUIT } from "@/lib/produit";
import { cn } from "@/lib/utils";

/**
 * Mise en page des écrans de la plateforme (direction artistique « L'écrin », reprise de
 * Kollex, T6e), aux couleurs du CSE : sa couleur (branding.couleur) devient l'accent,
 * calculé côté serveur (src/lib/accent.ts) et injecté en style. Thème sombre.
 * En-tête : emplacement du nom du produit (texte neutre, futur logo). Puis le nom du CSE
 * et le contenu, dans un panneau (sauf `panneau={false}` : accueil et ses tuiles).
 */
export function EcranCse({
  nom,
  branding,
  panneau = true,
  children,
}: {
  nom: string;
  branding?: unknown;
  panneau?: boolean;
  children: ReactNode;
}) {
  return (
    <div data-accent style={styleAccent(branding, "sombre")} className="flex min-h-full flex-1 flex-col bg-kl-bg text-kl-text">
      <header className="flex min-h-14 items-center border-b border-kl-line px-5 py-2 sm:px-8">
        <LienAccueil />
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-5 py-8 sm:justify-center sm:px-8 sm:py-12">
        <div className="flex flex-col gap-2">
          <p className="font-display text-[22px] leading-[1.2] font-bold sm:text-[26px]" data-testid="nom-cse">{nom}</p>
          <span aria-hidden className="h-1 w-10 rounded-kl-pill bg-kl-accent" />
        </div>
        {panneau ? <div className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-5 sm:p-6">{children}</div> : children}
      </main>
    </div>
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
      aria-label={`${PRODUIT} : retour à l'accueil`}
      data-testid="lien-accueil"
      className="rounded-kl-control outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-kl-focus"
    >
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
