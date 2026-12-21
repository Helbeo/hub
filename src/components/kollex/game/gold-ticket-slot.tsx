// Ticket d'or : gabarit dessiné en code, distinct d'une carte (encoches et ligne pointillée
// de ticket), dans la même famille que la Légendaire (liseré « foil » or → violet, texte or).
// Image du lot si l'admin en a téléversé une (lien temporaire), sinon visuel par défaut.
// Tailles : "xs" (vignette des cartes déjà révélées), "sm" (récapitulatif), "lg" (révélation).
// Réglages de lueur : src/lib/card-fx.ts (GOLD_TICKET_FX).
import { Sparkles, Ticket } from "lucide-react";
import { GOLD_TICKET_FX } from "@/lib/kollex/card-fx";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

export type GoldTicketInfo = { name: string; description?: string | null; image_url?: string | null };

export function GoldTicketSlot({ ticket, size = "sm", className }: { ticket?: GoldTicketInfo; size?: "xs" | "sm" | "lg"; className?: string }) {
  if (size === "xs") {
    return (
      <div
        data-testid="gold-ticket"
        className={cn("rounded-[6px] p-[1.5px] [aspect-ratio:1030/1527] [background:var(--kl-rarity-legendary-foil)]", className)}
      >
        <div className="flex h-full w-full items-center justify-center rounded-[5px] bg-kl-surface text-kx-or-texte">
          <Ticket className="size-5" aria-label={T.paquet.ticketOr} />
        </div>
      </div>
    );
  }
  const lg = size === "lg";
  return (
    <div
      data-testid="gold-ticket"
      className={cn("relative w-full [aspect-ratio:1030/1527]", lg ? "rounded-kl-card-lg p-[2px]" : "rounded-kl-card-sm p-[1.5px]", "[background:var(--kl-rarity-legendary-foil)]", className)}
      style={{ boxShadow: `var(--kl-shadow-card), 0 0 ${lg ? 36 : 14}px ${GOLD_TICKET_FX.glow}` }}
    >
      <div
        className={cn(
          "relative flex h-full w-full flex-col overflow-hidden bg-[linear-gradient(180deg,var(--kl-surface-2),var(--kl-bg))] text-kl-text",
          lg ? "gap-3 rounded-[12px] p-4" : "gap-1 rounded-[8.5px] p-1.5",
        )}
      >
        {/* Reflet or */}
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: `linear-gradient(115deg, transparent 30%, ${GOLD_TICKET_FX.sheen} 45%, transparent 60%)` }} />
        {/* En petit, le titre « Ticket d'or » devient une icône (jamais de texte sous 12 px). */}
        <div className={cn("relative flex items-center justify-center gap-1.5 font-semibold tracking-[0.2em] text-kx-or-texte uppercase", lg ? "text-sm" : "")}>
          <Ticket className={lg ? "size-5" : "size-4"} aria-hidden={lg ? true : undefined} aria-label={lg ? undefined : T.paquet.ticketOr} />
          {lg ? T.paquet.ticketOr : null}
        </div>
        <div className={cn("relative flex flex-1 items-center justify-center overflow-hidden border border-kl-line-strong bg-kl-surface", lg ? "rounded-[10px]" : "rounded-[4px]")}>
          {ticket?.image_url ? (
            // Image privée servie par un lien temporaire : pas d'optimisation Next.js.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={ticket.image_url} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="relative flex items-center justify-center text-kx-or-texte">
              <Ticket className={lg ? "size-24" : "size-8"} strokeWidth={1.25} aria-hidden />
              <Sparkles className={cn("absolute -top-2 -right-2 text-kx-or-texte", lg ? "size-8" : "size-3")} aria-hidden />
            </div>
          )}
        </div>
        {/* Ligne pointillée et encoches : c'est un ticket, pas une carte */}
        <div aria-hidden className="relative -mx-4 flex items-center">
          <span className={cn("shrink-0 rounded-kl-pill bg-kl-bg", lg ? "-ml-2 size-5" : "-ml-1 size-2.5")} />
          <span className="flex-1 border-t-[1.5px] border-dashed border-kl-line-strong" />
          <span className={cn("shrink-0 rounded-kl-pill bg-kl-bg", lg ? "-mr-2 size-5" : "-mr-1 size-2.5")} />
        </div>
        <div className="relative flex flex-col items-center gap-1 text-center">
          <span className={cn("font-display leading-tight font-bold text-kx-or-texte", lg ? "text-xl" : "line-clamp-2 text-[12px]")} data-testid="gold-ticket-name">
            {ticket?.name ?? T.paquet.ticketOr}
          </span>
          {lg ? (
            <>
              {ticket?.description ? <span className="line-clamp-3 text-sm text-kl-text-2">{ticket.description}</span> : null}
              <span className="text-sm font-semibold text-kl-text">{T.paquet.ticketOrGagne}</span>
              <span className="text-[13px] text-kl-muted">{T.paquet.ticketOrReclamer}</span>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
