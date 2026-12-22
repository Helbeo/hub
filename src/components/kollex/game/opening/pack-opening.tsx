"use client";

// Ouverture d'un paquet (phase 3.7, docs/phases/demande-phase3-7.md). Chef d'orchestre :
//   scellé → approche (le tirage open_pack est demandé dès le toucher) → zone de découpe →
//   découpe au doigt → ouverture (le haut s'envole, les cartes sortent) → pile →
//   révélation carte par carte → récapitulatif.
// Le tirage est fait et enregistré par la base AU TOUCHER du paquet. Dès la réponse, l'adresse
// devient /paquet/<id> : recharger ou quitter mène au récapitulatif, jamais à un nouveau tirage.
// Le god pack devient doré pendant l'approche, dès que la base l'a dit.
// « Passer » mène au récapitulatif à tout moment. Réglages : src/lib/opening/config.ts.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { preload } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { signalerModification } from "@/components/kollex/ecran-frais";
import { openPackAction } from "@/app/(modules)/kollex/actions";
import { BadgePopup } from "@/components/kollex/game/badge-popup";
import { preloadCardImage } from "@/components/kollex/game/game-card";
import { PackRecap } from "@/components/kollex/game/pack-recap";
import { RarityChip } from "@/components/kollex/ui/rarity-chip";
import { StatusChip } from "@/components/kollex/ui/status-chip";
import { Button, buttonVariants } from "@/components/ui/button";
import { BRAND } from "@/lib/kollex/brand";
import type { Rarity } from "@/lib/kollex/cards";
import type { PackSummary, UnseenBadge } from "@/lib/kollex/game-data";
import { APPROACH, GOD, OPEN, OPEN_PARTICLE_TOKENS, REDUCED, REVEAL, SEALED, effectFor } from "@/lib/kollex/opening/config";
import * as audio from "@/lib/kollex/opening/opening-audio";
import { usePrefersReducedMotion } from "@/lib/kollex/opening/use-reduced-motion";
import { T } from "@/lib/kollex/textes";
import { cn } from "@/lib/utils";
import { CardStack, type StackMode } from "./card-stack";
import { ParticleLayer, type ParticleBurst, type ParticleHandle } from "./particles";
import { RevealAura } from "./reveal-aura";
import { SoundToggle } from "./sound-toggle";
import { TearPack, type CutHint, type PackStage } from "./tear-pack";

type Phase = "sealed" | "approach" | "ready" | "opening" | "cards" | "recap" | "error";
type Result = { pack: PackSummary; tokenAwarded: boolean; newBadges: UnseenBadge[] };

/** Tailles calculées d'après l'écran. */
function useViewport() {
  const [vp, setVp] = useState({ w: 390, h: 760 });
  useLayoutEffect(() => {
    const update = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return vp;
}

const noopSubscribe = () => () => {};

/**
 * Page d'ouverture : repart de zéro à chaque nouvelle visite et pour chaque paquet (retouche 8).
 * Next garde en mémoire, cachées, les pages déjà visitées avec leur état (React <Activity>) :
 * sans cette clé, ouvrir un paquet bonus après un autre paquet réaffichait le paquet précédent.
 * bfcacheId change à chaque navigation (lien, redirection), mais pas quand seul ?bonus= change :
 * d'où l'ajout du paquet visé dans la clé. Retour arrière du navigateur : l'état est gardé.
 */
export function PackOpeningPage(props: { grantId: string | null; rarities: Rarity[]; music?: boolean }) {
  const { bfcacheId } = useRouter();
  return <PackOpening key={`${bfcacheId}:${props.grantId ?? "daily"}`} {...props} />;
}

export function PackOpening({ grantId, rarities, music = true }: { grantId: string | null; rarities: Rarity[]; music?: boolean }) {
  const reduced = usePrefersReducedMotion();
  // Vrai une fois la page interactive (les touchers sont alors pris en compte).
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const byId = useMemo(() => new Map(rarities.map((r) => [r.id, r])), [rarities]);
  const vp = useViewport();

  const [phase, setPhase] = useState<Phase>("sealed");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<{ message: string; existingPackId: string | null } | null>(null);
  const [packStage, setPackStage] = useState<PackStage>("sealed");
  const [stackMode, setStackMode] = useState<StackMode>("inside");
  const [stackReady, setStackReady] = useState(false);
  const [skipRequested, setSkipRequested] = useState(false);
  const [hint, setHint] = useState<CutHint>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [locked, setLocked] = useState(false);
  // Fin de la révélation (5ᵉ carte vue) : le récapitulatif est fêté (particules) ; pas après « Passer ».
  const [finished, setFinished] = useState(false);

  const started = useRef(false);
  const timers = useRef<number[]>([]);
  const gaugeFill = useRef<HTMLSpanElement>(null);
  const gaugeText = useRef<HTMLSpanElement>(null);
  const particles = useRef<ParticleHandle | null>(null);
  const scene = useRef<HTMLDivElement>(null);

  /** Gerbe de particules au centre de la scène (à 45 % de sa hauteur). */
  const burst = useCallback((b: Omit<ParticleBurst, "x" | "y">) => {
    const r = scene.current?.getBoundingClientRect();
    particles.current?.burst(r ? { ...b, x: r.left + r.width / 2, y: r.top + r.height * 0.45 } : b);
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
  const clearTimers = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  // Son : téléchargé dès l'affichage du paquet ; tout s'arrête quand on quitte l'écran.
  useEffect(() => {
    audio.preload(music);
    const stop = () => audio.stopAll();
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [music]);

  // ------------------------------------------------------------------ tailles
  const phone = vp.w < APPROACH.phoneMaxWidthPx;
  const zoom = phone ? APPROACH.scalePhone : APPROACH.scaleDesktop;
  const stageH = Math.max(320, vp.h - 210);
  const packWidth = Math.max(
    140,
    Math.min(vp.w * SEALED.widthVw, SEALED.maxWidthPx, (vp.w * APPROACH.maxWidthVw) / zoom, (stageH * SEALED.maxZoomedHeight * 3) / 5 / zoom),
  );
  const cardWidth = Math.max(
    150,
    Math.min(vp.w - REVEAL.cardSideMarginPx, REVEAL.cardMaxWidthPx, ((vp.h - REVEAL.cardReservedHeightPx) * 1030) / 1527),
  );

  // ------------------------------------------------------------------ tirage (au toucher)
  function requestDraw() {
    if (started.current) return;
    started.current = true;
    void openPackAction(grantId).then((res) => {
      if (!res.ok) {
        clearTimers();
        setError({ message: res.error, existingPackId: res.existingPackId ?? null });
        setPhase("error");
        return;
      }
      signalerModification();
      // Le paquet est enregistré : un rechargement mène désormais au récapitulatif.
      window.history.replaceState(null, "", `/kollex/paquet/${res.pack.pack_id}`);
      res.pack.cards.forEach((c) => {
        if (!c.gold_ticket) preloadCardImage(c.image_path);
      });
      setResult({ pack: res.pack, tokenAwarded: res.tokenAwarded, newBadges: res.unseenBadges });
    });
  }

  function approach() {
    if (phase !== "sealed") return;
    // Déblocage du son DANS le toucher (iPhone), puis musique en fondu.
    audio.unlock();
    audio.startMusic();
    requestDraw();
    setPhase("approach");
    setPackStage("approach");
    later(() => {
      setPhase((p) => (p === "approach" ? "ready" : p));
      setPackStage((s) => (s === "approach" ? "ready" : s));
    }, reduced ? REDUCED.approachMs : APPROACH.ms);
  }

  function skip() {
    clearTimers();
    audio.stopAll();
    requestDraw();
    setSkipRequested(true);
  }

  // ------------------------------------------------------------------ découpe réussie → ouverture
  function onCutComplete() {
    setPhase("opening");
    setPackStage("opening");
    setHint(null);
    audio.play("tear");
    audio.duck(OPEN.musicDuckS);
    // Gerbe or à l'ouverture (×1,5 pour un god pack, déjà connu : le tirage a eu lieu au toucher).
    const count = Math.round(OPEN.particles * (result?.pack.is_god ? GOD.openParticlesFactor : 1));
    burst({ count, tokens: OPEN_PARTICLE_TOKENS, strong: true });
    const t = reduced
      ? { fan: REDUCED.fanAtMs, fall: REDUCED.packFallAtMs, stack: REDUCED.stackAtMs, ready: REDUCED.readyAtMs }
      : { fan: OPEN.fanAtMs, fall: OPEN.packFallAtMs, stack: OPEN.stackAtMs, ready: OPEN.readyAtMs };
    later(() => {
      setStackMode("fan");
      burst({ count: OPEN.fanParticles, tokens: OPEN_PARTICLE_TOKENS });
    }, t.fan);
    later(() => setPackStage("gone"), t.fall);
    later(() => setStackMode("stack"), t.stack);
    later(() => setStackReady(true), t.ready);
  }
  // Étape affichée : « Passer » mène au récapitulatif dès que le paquet est connu ;
  // pile prête ET paquet connu : la première carte peut être révélée.
  const view: Phase =
    skipRequested && result && phase !== "error" ? "recap" : phase === "opening" && stackReady && result ? "cards" : phase;
  const shownStack: StackMode = view === "cards" ? "cards" : stackMode;

  const onProgress = useCallback((p: number) => {
    if (gaugeFill.current) gaugeFill.current.style.width = `${p * 100}%`;
    if (gaugeText.current) gaugeText.current.textContent = T.paquet.progression(Math.round(p * 100));
  }, []);

  // ------------------------------------------------------------------ révélation
  const cards = result?.pack.cards ?? null;
  const current = cards?.[index];
  const currentRarity = current && !current.gold_ticket ? byId.get(current.rarity_id) : undefined;
  const isLast = index === 4;

  function onCardTap() {
    if (view !== "cards" || locked || !cards) return;
    setLocked(true);
    audio.unlock(); // reprend le son s'il a été suspendu (appel, écran verrouillé)
    if (!flipped) {
      const fx = effectFor(current?.gold_ticket ? "gold_ticket" : currentRarity?.code);
      audio.play("click");
      // Son de la rareté, APRÈS le début du retournement (rien ne trahit avant).
      later(() => {
        audio.play(fx.sound);
        audio.duck(fx.duckS);
      }, fx.soundAtMs);
      later(() => {
        setFlipped(true);
        if (fx.vibrate && !reduced && "vibrate" in navigator) navigator.vibrate(fx.vibrate);
      }, REVEAL.flipDelayMs);
      // Particules de la rareté, APRÈS le début du retournement (rien ne trahit avant).
      later(() => burst({ count: fx.particles, tokens: fx.particleTokens, strong: fx.sound === "legend" }), fx.particlesAtMs);
      later(() => setLocked(false), fx.lockMs);
      return;
    }
    if (isLast) {
      clearTimers();
      setFinished(true);
      setSkipRequested(true); // fin de la révélation : récapitulatif
      return;
    }
    audio.play("slide");
    setFlipped(false);
    setIndex((i) => i + 1);
    later(() => setLocked(false), REVEAL.nextLockMs);
  }

  // ------------------------------------------------------------------ rendu
  if (view === "recap" && result) {
    return (
      <>
        <PackRecap pack={result.pack} rarities={rarities} tokenAwarded={result.tokenAwarded} celebrate={finished} soundToggle={finished ? <SoundToggle /> : null} />
        {result.newBadges.length > 0 ? <BadgePopup badges={result.newBadges} /> : null}
      </>
    );
  }

  if (view === "error" && error) {
    return (
      <div className="mx-auto flex w-full max-w-sm flex-col items-center gap-4 py-10 text-center" data-testid="pack-error">
        <p role="alert" className="rounded-kl-panel bg-kl-surface px-4 py-3 text-sm font-medium text-kl-danger">{error.message}</p>
        {error.existingPackId ? (
          <Link href={`/kollex/paquet/${error.existingPackId}`} className={buttonVariants({ size: "lg" })} data-testid="see-existing-pack">
            {T.accueil.revoirPaquet}
          </Link>
        ) : null}
        <Link href="/kollex" className={buttonVariants({ variant: "ghost" })}>{T.paquet.retourAccueil}</Link>
      </div>
    );
  }

  // Images dorées chargées d'avance pour TOUS les paquets : aucun blanc au passage à l'or, et rien
  // n'indique un god pack avant la réponse de la base.
  preload(BRAND.pack.imageGod, { as: "image" });
  preload(BRAND.cardBack.imageGod, { as: "image" });

  const god = Boolean(result?.pack.is_god);
  const showPack = view !== "cards";
  const sealed = view === "sealed";
  const fade = { duration: (reduced ? REDUCED.transitionMs : 500) / 1000 };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-kl-bg pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-kl-text"
      // Écrin clair (K4a) : l'ouverture garde la scène sombre de Kollex (design-tokens.css).
      data-scene="sombre"
      data-testid="pack-opening"
      data-phase={view}
      data-hydrated={hydrated || undefined}
    >
      {/* Barre du haut : titre (ou position), « Passer » toujours disponible */}
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <span className="text-[13px] font-medium text-kl-muted tabular">
          {view === "cards" ? T.paquet.position(index + 1) : grantId ? T.paquet.titreBonus : T.paquet.titre}
        </span>
        <div className="flex items-center gap-1">
          <SoundToggle />
          <Button variant="ghost" size="sm" onClick={skip} disabled={skipRequested} data-testid="skip">
            {T.paquet.passer}
          </Button>
        </div>
      </div>

      {/* Texte au-dessus du paquet : se replie à l'approche */}
      <motion.div
        className="shrink-0 overflow-hidden px-6 text-center"
        initial={false}
        animate={sealed ? { height: "auto", opacity: 1 } : { height: 0, opacity: 0 }}
        transition={{ duration: (reduced ? REDUCED.transitionMs : APPROACH.ms * 0.8) / 1000, ease: APPROACH.ease }}
      >
        <p className="font-display text-[22px] font-bold">{grantId ? T.paquet.titreBonus : T.paquet.recapTitre}</p>
      </motion.div>

      {/* Particules : une seule couche, au-dessus de la scène, sans capter les touchers ;
          poussières or pendant tout l'écran d'ouverture. */}
      <ParticleLayer handleRef={particles} dust reduced={reduced} className="pointer-events-none absolute inset-0 z-20" />

      {/* Scène */}
      <div ref={scene} className="relative flex min-h-0 flex-1 items-center justify-center">
        {/* Pastille de rareté et position, au-dessus de la carte révélée */}
        {view === "cards" ? (
          <div className="absolute inset-x-0 top-0 z-10 flex h-8 items-center justify-center gap-2" aria-live="polite">
            {flipped && current ? (
              <motion.div key={index} className="flex items-center gap-2" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                {current.gold_ticket ? <StatusChip tone="accent">{T.paquet.ticketOr}</StatusChip> : <RarityChip rarity={currentRarity} />}
                <span className="text-[13px] font-medium text-kl-muted tabular">{index + 1} / 5</span>
              </motion.div>
            ) : null}
          </div>
        ) : null}

        <AnimatePresence>
          {showPack ? (
            <motion.div key="pack" className="absolute inset-0 flex items-center justify-center" exit={{ opacity: 0 }} transition={fade}>
              <TearPack
                stage={packStage}
                god={god}
                width={packWidth}
                scale={zoom}
                reduced={reduced}
                onTap={approach}
                onCutComplete={onCutComplete}
                onHint={setHint}
                onProgress={onProgress}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>

        {view === "opening" || view === "cards" ? (
          <div className="absolute inset-x-0 top-9 bottom-0">
            {/* Aura de la carte révélée (derrière la pile), éteinte à la carte suivante */}
            <AnimatePresence>
              {view === "cards" && flipped && current ? (
                <RevealAura key={index} fx={effectFor(current.gold_ticket ? "gold_ticket" : currentRarity?.code)} cardWidth={cardWidth} reduced={reduced} />
              ) : null}
            </AnimatePresence>
            <CardStack
              mode={shownStack}
              cards={cards}
              rarities={byId}
              index={index}
              flipped={flipped}
              cardWidth={cardWidth}
              viewportWidth={vp.w}
              reduced={reduced}
              waiting={view === "opening" && stackReady && !result}
              god={god}
              onTap={onCardTap}
            />
          </div>
        ) : null}
      </div>

      {/* Indications et commandes, sous la scène */}
      <div className="flex min-h-[150px] shrink-0 flex-col items-center justify-start gap-2 px-6 pt-2 pb-5 text-center">
        {sealed ? (
          <p className="text-sm text-kl-text-2">{T.paquet.approcher}</p>
        ) : null}
        {view === "approach" ? (
          <p className="text-sm text-kl-muted" aria-live="polite">{T.paquet.approche}</p>
        ) : null}
        {view === "approach" || view === "ready" ? (
          god ? <p className="font-display text-[18px] font-bold text-kx-or" aria-live="polite">{T.paquet.godPack}</p> : null
        ) : null}
        {view === "ready" ? (
          <>
            <div aria-live="polite" className="flex min-h-11 flex-col items-center justify-center">
              {hint ? (
                <p className="text-sm font-medium text-kl-text" data-testid="cut-hint">{hint === "start" ? T.paquet.commenceGauche : T.paquet.recommencer}</p>
              ) : (
                <>
                  <p className="text-sm font-medium text-kl-text">{T.paquet.glisser}</p>
                  <p className="text-[13px] text-kl-muted">{T.paquet.glisserDetail}</p>
                </>
              )}
            </div>
            <div className="flex items-center gap-3" data-testid="cut-meter">
              <span
                className="relative block h-[2px] w-[170px] overflow-hidden rounded-kl-pill bg-kl-surface-2"
                role="presentation"
              >
                <span ref={gaugeFill} className="absolute inset-y-0 left-0 block w-0 bg-kx-or" />
              </span>
              <span ref={gaugeText} className="w-12 text-left text-[13px] font-medium text-kl-text-2 tabular" aria-label={T.paquet.progressionAria}>
                {T.paquet.progression(0)}
              </span>
            </div>
          </>
        ) : null}
        {view === "cards" ? (
          <>
            <Button
              size="lg"
              className="min-w-[240px]"
              onClick={onCardTap}
              disabled={locked}
              data-testid="reveal-button"
            >
              {!flipped ? T.paquet.revelerCarte : isLast ? T.paquet.voirCinq : T.paquet.carteSuivanteBouton}
            </Button>
            <ol className="mt-2 flex gap-2" aria-hidden>
              {Array.from({ length: 5 }, (_, i) => (
                <li
                  key={i}
                  className={cn(
                    "h-[3px] w-6 rounded-kl-pill transition-colors duration-300",
                    i < index ? "bg-kl-text-2" : i === index ? "bg-kx-or" : "bg-kl-surface-2",
                  )}
                />
              ))}
            </ol>
          </>
        ) : null}
      </div>
    </div>
  );
}
