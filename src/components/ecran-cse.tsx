import type { CSSProperties, ReactNode } from "react";
import { brandColor } from "@/lib/auth-rules";
import { PRODUIT } from "@/lib/produit";

/** Mise en page des écrans de la plateforme, aux couleurs du CSE (branding.couleur). */
export function EcranCse({ nom, branding, children }: { nom: string; branding?: unknown; children: ReactNode }) {
  const couleur = brandColor(branding);
  const style = { "--cse": couleur ?? "var(--primary)", "--cse-texte": couleur ? "#ffffff" : "var(--primary-foreground)" } as CSSProperties;
  return (
    <main style={style} className="flex flex-1 flex-col items-center justify-center p-6">
      <div className="flex w-full max-w-sm flex-col gap-5">
        <header className="flex flex-col gap-1 text-center">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">{PRODUIT}</p>
          <p className="text-lg font-semibold" data-testid="nom-cse">{nom}</p>
          <span aria-hidden className="mx-auto mt-1 h-1 w-12 rounded-full bg-[var(--cse)]" />
        </header>
        {children}
      </div>
    </main>
  );
}

export const classeBouton =
  "inline-flex h-11 w-full items-center justify-center rounded-lg bg-[var(--cse)] px-4 font-semibold text-[var(--cse-texte)] hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cse)]";
export const classeBoutonSecondaire =
  "inline-flex h-11 w-full items-center justify-center rounded-lg border border-border px-4 font-medium hover:bg-accent";
export const classeChamp =
  "h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:border-[var(--cse)] focus-visible:ring-2 focus-visible:ring-[var(--cse)]/40";

export function Message({ type = "info", children }: { type?: "info" | "erreur"; children: ReactNode }) {
  return (
    <p
      role={type === "erreur" ? "alert" : "status"}
      className={`rounded-lg bg-muted px-3 py-2.5 text-sm ${type === "erreur" ? "text-destructive" : ""}`}
    >
      {children}
    </p>
  );
}
