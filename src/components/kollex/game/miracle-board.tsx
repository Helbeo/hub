"use client";

// Pioche miracle, à l'aveugle.
// 1. Les paquets de collègues proposés (5 cartes visibles chacun).
// 2. Le joueur en choisit un : les cartes se retournent et se mélangent (purement visuel).
// 3. Il en désigne une : miracle_pick tire la carte côté serveur ; elle se retourne.
// Le navigateur ne connaît la carte obtenue qu'après la réponse de la base.

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MotionConfig, motion, useReducedMotion } from "motion/react";
import { pickAction } from "@/app/(modules)/kollex/actions";
import { signalerModification } from "@/components/kollex/ecran-frais";
import { GameCard } from "@/components/kollex/game/game-card";
import { RarityChip } from "@/components/kollex/ui/rarity-chip";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Rarity } from "@/lib/kollex/cards";
import type { MiracleCard, MiracleOffer } from "@/lib/kollex/game-data";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

type Phase = "list" | "reveal" | "shuffle" | "choose" | "picking" | "flip" | "done" | "error";
type Picked = Omit<MiracleCard, "position">;

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

function shuffled(a: number[]): number[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

export function MiracleBoard(props: { offer: MiracleOffer; rarities: Rarity[]; bonusPoints: number }) {
  return (
    <MotionConfig reducedMotion="user">
      <Board {...props} />
    </MotionConfig>
  );
}

function Board({ offer, rarities, bonusPoints }: { offer: MiracleOffer; rarities: Rarity[]; bonusPoints: number }) {
  const router = useRouter();
  const reduced = useReducedMotion() ?? false;
  const t = (ms: number) => (reduced ? Math.min(ms, 100) : ms);
  const byId = new Map(rarities.map((r) => [r.id, r]));

  const [phase, setPhase] = useState<Phase>("list");
  const [packIndex, setPackIndex] = useState<number | null>(null);
  const [order, setOrder] = useState([0, 1, 2, 3, 4]); // emplacement → identité visuelle
  const [chosenSlot, setChosenSlot] = useState<number | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0); // invalide un enchaînement si le joueur change de paquet
  const picking = useRef(false);

  const pack = packIndex !== null ? offer.packs[packIndex] : null;

  async function choosePack(i: number) {
    const id = ++run.current;
    setPackIndex(i);
    setOrder([0, 1, 2, 3, 4]);
    setPhase("reveal");
    await wait(t(900));
    if (run.current !== id) return;
    setPhase("shuffle");
    await wait(t(450)); // retournement
    for (let k = 0; k < (reduced ? 1 : 6); k++) {
      if (run.current !== id) return;
      setOrder((o) => shuffled(o));
      await wait(t(300));
    }
    if (run.current !== id) return;
    setPhase("choose");
  }

  async function designate(slot: number) {
    if (phase !== "choose" || !pack || picking.current) return;
    picking.current = true;
    setChosenSlot(slot);
    setPhase("picking");
    const res = await pickAction(pack.pack_id);
    if (!res.ok) {
      setError(res.error);
      setPhase("error");
      return;
    }
    signalerModification();
    setPicked(res.card);
    setPhase("flip");
    await wait(t(1100));
    setPhase("done");
  }

  function back() {
    run.current++;
    setPackIndex(null);
    setPhase("list");
  }

  // -- Résultat ---------------------------------------------------------------
  if (phase === "done" && picked && pack) {
    const rarity = byId.get(picked.rarity_id);
    return (
      <section className="mx-auto flex w-full max-w-sm flex-col items-center gap-4 text-center" data-testid="miracle-result">
        <p className="text-[13px] font-semibold tracking-[0.14em] text-kl-muted uppercase">{T.pioche.obtenue}</p>
        <motion.div className="w-[52%] max-w-[220px]" initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
          <GameCard card={picked} rarity={rarity} size="lg" preload />
        </motion.div>
        <div className="flex flex-col items-center gap-1">
          <p className="font-display text-[22px] font-bold">{picked.name}</p>
          <RarityChip rarity={rarity} />
        </div>
        <p className="rounded-kl-panel bg-kl-surface px-4 py-3 text-sm text-kl-text-2" data-testid="miracle-bonus">
          {T.pioche.gagne(pack.owner_name, bonusPoints)}
        </p>
        <div className="flex w-full flex-col gap-2">
          <Link href="/kollex/collection" className={buttonVariants({ size: "lg" })}>{T.pioche.voirCollection}</Link>
          <Link href="/" className={buttonVariants({ variant: "ghost" })}>{T.paquet.retourAccueil}</Link>
        </div>
      </section>
    );
  }

  if (phase === "error") {
    return (
      <div className="mx-auto flex max-w-sm flex-col items-center gap-4 py-8 text-center" data-testid="miracle-error">
        <p role="alert" className="rounded-kl-panel bg-kl-surface px-4 py-3 text-sm font-medium text-kl-danger">{error}</p>
        <Button variant="outline" onClick={() => router.refresh()}>{T.pioche.reessayer}</Button>
      </div>
    );
  }

  // -- Paquet choisi : retournement, mélange, désignation -----------------------
  if (pack) {
    const faceUp = phase === "reveal";
    return (
      <section className="mx-auto flex w-full max-w-md flex-col items-center gap-4" data-testid="miracle-pack">
        <p className="font-semibold">{T.pioche.paquetDe(pack.owner_name)}</p>
        <ul className="flex w-full flex-wrap justify-center gap-3">
          {order.map((visual, slot) => {
            const original = pack.cards[visual];
            const isChosen = chosenSlot === slot;
            const showFront = faceUp || (isChosen && (phase === "flip" || phase === "done"));
            const front = isChosen && picked ? picked : original;
            return (
              <motion.li key={visual} layout transition={{ duration: t(280) / 1000 }} className="w-[28%] max-w-[120px]">
                <button
                  type="button"
                  disabled={phase !== "choose"}
                  onClick={() => void designate(slot)}
                  className={cn("block w-full [perspective:900px]", phase === "choose" && "cursor-pointer", isChosen && phase === "picking" && "animate-pulse")}
                  aria-label={phase === "choose" ? T.pioche.designer : undefined}
                  data-testid="miracle-slot"
                >
                  <motion.div
                    className="relative w-full [transform-style:preserve-3d]"
                    animate={{ rotateY: showFront ? 0 : 180, scale: isChosen && phase !== "choose" ? 1.08 : 1 }}
                    transition={{ duration: t(450) / 1000 }}
                  >
                    <div className="[backface-visibility:hidden]">
                      <GameCard card={front} rarity={byId.get(front.rarity_id)} />
                    </div>
                    <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]">
                      <GameCard variant="back" />
                    </div>
                  </motion.div>
                </button>
              </motion.li>
            );
          })}
        </ul>
        <p className="h-5 text-sm text-kl-muted" aria-live="polite">
          {phase === "shuffle" ? T.pioche.melange : phase === "choose" ? T.pioche.designer : phase === "picking" ? T.pioche.tirage : ""}
        </p>
        {phase === "choose" ? (
          <Button variant="ghost" onClick={back}>{T.pioche.changer}</Button>
        ) : null}
      </section>
    );
  }

  // -- Liste des paquets proposés ------------------------------------------------
  return (
    <section className="flex flex-col gap-3" data-testid="miracle-offers">
      <p className="text-kl-text-2">{T.pioche.intro}</p>
      <ul className="flex flex-col gap-3">
        {offer.packs.map((p, i) => (
          <li key={p.pack_id}>
            <button
              type="button"
              onClick={() => void choosePack(i)}
              className="flex w-full flex-col gap-3 rounded-kl-panel bg-kl-surface p-4 text-left transition-colors hover:bg-kl-surface-2"
              data-testid="miracle-offer"
            >
              <span className="flex items-center justify-between gap-2 font-semibold">
                {T.pioche.paquetDe(p.owner_name)}
                <span className="text-[13px] font-semibold text-kx-or-texte">{T.pioche.choisirPaquet}</span>
              </span>
              <span className="grid grid-cols-5 gap-1.5">
                {p.cards.map((c) => (
                  <GameCard key={c.position} card={c} rarity={byId.get(c.rarity_id)} />
                ))}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
