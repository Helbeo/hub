"use client";

// Récapitulatif d'un paquet ouvert : les 5 cartes, « Nouveau » calculé par la base.
// Phase 3.7, étape 3 (docs/phases/demande-phase3-7.md §3.6) : éventail léger sur ordinateur (−5° à +5°),
// grille 3 + 2 sur téléphone ; 55 particules or à la fin de la révélation (pas après un
// rechargement ni après « Passer ») ; toucher une carte ouvre la vue en grand.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { GameCard } from "@/components/kollex/game/game-card";
import { GoldTicketSlot } from "@/components/kollex/game/gold-ticket-slot";
import { ParticleLayer, type ParticleHandle } from "@/components/kollex/game/opening/particles";
import { RecapViewer } from "@/components/kollex/game/recap-viewer";
import { RarityChip } from "@/components/kollex/ui/rarity-chip";
import { buttonVariants } from "@/components/ui/button";
import type { Rarity } from "@/lib/kollex/cards";
import type { PackSummary } from "@/lib/kollex/game-data";
import { RECAP } from "@/lib/kollex/opening/config";
import { fanPose } from "@/lib/kollex/opening/recap";
import { usePrefersReducedMotion } from "@/lib/kollex/opening/use-reduced-motion";
import { formatDateTimeParis } from "@/lib/kollex/paris-time";
import { StatusChip } from "@/components/kollex/ui/status-chip";
import { ScreenTitle } from "@/components/kollex/ui/typography";
import { T } from "@/lib/kollex/textes";

export function PackRecap({
  pack,
  rarities,
  tokenAwarded = false,
  celebrate = false,
  soundToggle = null,
}: {
  pack: PackSummary;
  rarities: Rarity[];
  tokenAwarded?: boolean;
  /** Vrai juste après la révélation des 5 cartes : gerbe de particules or. */
  celebrate?: boolean;
  /** Bouton son, quand la musique de l'ouverture continue sur le récapitulatif. */
  soundToggle?: ReactNode;
}) {
  const byId = new Map(rarities.map((r) => [r.id, r]));
  const reduced = usePrefersReducedMotion();
  const [viewing, setViewing] = useState<number | null>(null);
  const particles = useRef<ParticleHandle | null>(null);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!celebrate) return;
    const r = list.current?.getBoundingClientRect();
    particles.current?.burst({ count: RECAP.particles, tokens: RECAP.particleTokens, strong: true, ...(r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : {}) });
  }, [celebrate]);

  return (
    <section data-testid="pack-recap" className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      {celebrate ? <ParticleLayer handleRef={particles} reduced={reduced} className="pointer-events-none fixed inset-0 z-40" /> : null}
      {soundToggle ? <div className="fixed top-[calc(0.5rem+env(safe-area-inset-top))] right-2 z-40">{soundToggle}</div> : null}
      <header className="flex flex-col items-center gap-1 text-center">
        <ScreenTitle>{pack.kind === "bonus" ? T.paquet.recapTitreBonus : T.paquet.recapTitre}</ScreenTitle>
        {pack.is_god ? <StatusChip tone="accent">{T.paquet.recapGod}</StatusChip> : null}
        <p className="text-[13px] text-kl-muted">{T.paquet.ouvertLe(formatDateTimeParis(pack.opened_at))}</p>
      </header>

      {tokenAwarded ? (
        <p className="mx-auto rounded-kl-pill bg-kl-surface px-4 py-2 text-sm font-semibold text-kx-or-texte" data-testid="token-awarded">
          {T.paquet.jetonGagne}
        </p>
      ) : null}

      {/* Téléphone : 3 cartes puis 2, centrées. Ordinateur : éventail léger sur une ligne. */}
      <ol ref={list} className="flex flex-wrap justify-center gap-x-3 gap-y-4 sm:flex-nowrap sm:gap-x-4 sm:pt-2 sm:pb-6">
        {pack.cards.map((c, i) => {
          const pose = fanPose(i, pack.cards.length);
          const style = { "--fan-r": `${pose.rotate}deg`, "--fan-y": `${pose.y}px` } as CSSProperties;
          const label = c.gold_ticket ? T.paquet.ticketOr : c.name;
          return (
            <li
              key={c.position}
              className="flex w-[calc((100%-1.5rem)/3)] flex-col items-center gap-1.5 sm:w-auto sm:flex-1 sm:[rotate:var(--fan-r)] sm:[translate:0_var(--fan-y)]"
              style={style}
              data-testid="recap-card"
            >
              <button
                type="button"
                className="w-full cursor-zoom-in rounded-kl-card-sm transition-transform hover:-translate-y-1"
                onClick={() => setViewing(i)}
                aria-label={T.paquet.voirEnGrand(label)}
              >
                {c.gold_ticket ? (
                  <GoldTicketSlot ticket={c} />
                ) : (
                  <GameCard card={c} rarity={byId.get(c.rarity_id)} isNew={c.is_new} preload />
                )}
              </button>
              {c.gold_ticket ? null : <RarityChip rarity={byId.get(c.rarity_id)} className="px-2 text-[12px]" />}
            </li>
          );
        })}
      </ol>
      <p className="text-center text-[13px] text-kl-muted">{T.paquet.toucherPourAgrandir}</p>

      <div className="mx-auto flex w-full max-w-xs flex-col gap-2">
        <Link href="/kollex/collection" className={buttonVariants({ size: "lg" })}>{T.paquet.voirCollection}</Link>
        <Link href="/kollex" className={buttonVariants({ variant: "ghost" })}>{T.paquet.retourAccueil}</Link>
      </div>

      <RecapViewer cards={pack.cards} rarities={byId} index={viewing} onIndex={setViewing} reduced={reduced} />
    </section>
  );
}
