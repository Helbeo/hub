import { Megaphone } from "lucide-react";
import { dateLongue } from "@/lib/invitations";

/**
 * Bandeau « Message du CSE » de l'accueil (migration 21), au-dessus de « Vos applications ».
 * Le message vient du CSE : sa couleur (accent) marque le bandeau ; le HUB garde son cadre
 * neutre (carte blanche, tokens --hub-*). Texte brut : sauts de ligne gardés, aucun HTML.
 */
export function BandeauAnnonce({ message, publieLe, titre = "Message du CSE" }: { message: string; publieLe: string; titre?: string }) {
  return (
    <section
      aria-labelledby="titre-annonce"
      data-testid="annonce"
      className="relative flex gap-4 overflow-hidden rounded-hub-card border border-hub-line bg-hub-surface p-5 pl-6 shadow-hub sm:p-6 sm:pl-7"
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-kl-accent" />
      <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-hub-surface-2 text-kl-accent-text">
        <Megaphone className="size-5" />
      </span>
      <div className="flex min-w-0 flex-col gap-1.5">
        <h2 id="titre-annonce" className="text-xs font-semibold tracking-[0.12em] text-hub-muted uppercase">{titre}</h2>
        <p className="text-[15px] leading-relaxed break-words whitespace-pre-line text-hub-text" data-testid="annonce-message">{message}</p>
        <p className="text-xs text-hub-muted">Publié le {dateLongue(publieLe)}</p>
      </div>
    </section>
  );
}
