"use client";

// Composant « Carte », utilisé partout (grille, détail, paquet, pioche).
//   variant : "owned" (carte possédée), "silhouette" (carte manquante), "back" (dos)
//   size    : "sm" (grille) ou "lg" (vue en grand)
// La brillance dépend de la rareté ; ses réglages sont dans src/lib/card-fx.ts.
// DA (docs/DESIGN.md §7) : arrondi 10 px (petit) / 14 px (grand), ombre sous la carte possédée,
// silhouette en surface 2 sans ombre.
// Rien n'est décidé ici : la carte affiche ce que la base a renvoyé.

import Image, { getImageProps } from "next/image";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { CardBack } from "@/components/kollex/brand/card-back";
import { cn } from "@/lib/utils";
import { GLARE_TOKEN, HOLO_GRADIENT, shineFor, tokenAlpha } from "@/lib/kollex/card-fx";
import { cardImageUrl, type CardFace, type Rarity } from "@/lib/kollex/cards";
import { T } from "@/lib/kollex/textes";

type Props = {
  variant?: "owned" | "silhouette" | "back";
  card?: CardFace | null;
  rarity?: Rarity | null;
  size?: "sm" | "lg";
  /** Nombre d'exemplaires possédés : pastille « ×n » à partir de 2. */
  count?: number;
  /** Pastille « Nouveau » (calculée par la base). */
  isNew?: boolean;
  /** Charger l'image en priorité (carte visible dès l'arrivée). */
  preload?: boolean;
  /** Dos doré (variant "back") : cartes d'un god pack déjà ouvert. */
  god?: boolean;
  className?: string;
};

// Coins arrondis (tokens) : 10 px en petit, 14 px en grand.
const RADIUS = { sm: "rounded-kl-card-sm", lg: "rounded-kl-card-lg" } as const;

const SIZES = {
  sm: "(max-width: 640px) 33vw, 180px",
  lg: "(max-width: 640px) 90vw, 440px",
};

/**
 * Précharge l'image d'une carte en grand (même adresse que celle qu'affichera GameCard),
 * SANS l'ajouter à la page : rien de visible ni de lisible avant le retournement.
 */
export function preloadCardImage(imagePath: string | null | undefined) {
  const src = cardImageUrl(imagePath);
  if (!src || typeof window === "undefined") return;
  const { props } = getImageProps({ src, alt: "", fill: true, sizes: SIZES.lg, unoptimized: isLocalImageHost() });
  const img = new window.Image();
  if (props.sizes) img.sizes = props.sizes;
  if (props.srcSet) img.srcset = props.srcSet;
  img.src = props.src;
}

function isLocalImageHost(): boolean {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return /\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(base);
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

export function GameCard({ variant = "owned", card, rarity, size = "sm", count, isNew, preload, god, className }: Props) {
  const frame = "relative isolate w-full select-none [aspect-ratio:1030/1527]";

  if (variant === "silhouette") {
    // Carte manquante : dos de carte éteint + numéro (et symbole de rareté si connu) — DESIGN.md §11.1.
    return (
      <div
        role="img"
        aria-label={T.carte.manquante(card?.number ?? "?")}
        data-variant="silhouette"
        className={cn(frame, RADIUS[size], "overflow-hidden bg-kl-surface-2", className)}
      >
        <div aria-hidden className="absolute inset-0 opacity-25 grayscale">
          <CardBack />
        </div>
        <div aria-hidden className="absolute inset-0 grid place-items-center">
          <div className="flex flex-col items-center gap-1 rounded-kl-control bg-kl-bg/80 px-2 py-1.5">
            <span className={cn("font-display font-bold text-kl-text-2 tabular", size === "lg" ? "text-4xl" : "text-sm")}>
              {card?.number ?? "?"}
            </span>
            {rarity ? <span className={cn("leading-none text-kl-muted", size === "lg" ? "text-base" : "text-[11px]")}>{rarity.symbol}</span> : null}
          </div>
        </div>
      </div>
    );
  }

  if (variant === "back") {
    return (
      <div
        role="img"
        aria-label={T.carte.dos}
        data-variant="back"
        // Dos de carte de la marque (src/lib/kollex/brand.ts), identique pour toutes les raretés.
        className={cn(frame, RADIUS[size], "overflow-hidden shadow-kl-card", className)}
      >
        <CardBack god={god} />
      </div>
    );
  }

  return <OwnedCard card={card} rarity={rarity} size={size} count={count} isNew={isNew} preload={preload} className={cn(frame, RADIUS[size], className)} />;
}

function OwnedCard({ card, rarity, size, count, isNew, preload, className }: Omit<Props, "variant" | "god"> & { size: "sm" | "lg" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const reduced = usePrefersReducedMotion();
  const shine = shineFor(rarity?.code);
  const hasShine = shine.glare > 0 || shine.holo > 0;
  const src = cardImageUrl(card?.image_path);

  // Position du reflet (0 à 1) et inclinaison, appliquées sans re-rendu.
  const apply = (x: number, y: number, active: boolean) => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
    el.style.setProperty("--shine-on", active ? "1" : "0.35");
    const tilt = reduced ? 0 : shine.tilt;
    el.style.setProperty("--rx", `${((0.5 - y) * 2 * tilt).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${((x - 0.5) * 2 * tilt).toFixed(2)}deg`);
  };

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!hasShine) return;
    const r = e.currentTarget.getBoundingClientRect();
    apply((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, true);
  };
  const onLeave = () => hasShine && apply(0.5, 0.3, false);

  // Vue en grand : le reflet suit l'inclinaison du téléphone, si le navigateur
  // le permet sans demander d'autorisation (sur iPhone : reflet au toucher seulement).
  useEffect(() => {
    if (size !== "lg" || !hasShine || typeof window === "undefined" || !("DeviceOrientationEvent" in window)) return;
    const DOE = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof DOE.requestPermission === "function") return;
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      const x = Math.min(1, Math.max(0, 0.5 + e.gamma / 60));
      const y = Math.min(1, Math.max(0, 0.5 + (e.beta - 45) / 60));
      apply(x, y, true);
    };
    window.addEventListener("deviceorientation", onTilt);
    return () => window.removeEventListener("deviceorientation", onTilt);
    // apply ne dépend que de reduced et shine, déjà dans les dépendances via size/hasShine
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, hasShine, reduced]);

  const shadow = size === "lg" ? "var(--kl-shadow-card-lg)" : "var(--kl-shadow-card)";
  const style = {
    "--mx": "50%",
    "--my": "30%",
    "--rx": "0deg",
    "--ry": "0deg",
    "--shine-on": "0.35",
    transform: "perspective(900px) rotateX(var(--rx)) rotateY(var(--ry))",
    transition: reduced ? "none" : "transform 200ms ease-out",
    boxShadow: shine.glow ? `${shadow}, 0 0 ${size === "lg" ? 28 : 12}px ${shine.glow}` : shadow,
  } as CSSProperties;

  return (
    <div
      ref={ref}
      data-variant="owned"
      data-rarity={rarity?.code}
      className={cn(className, "overflow-hidden bg-kl-surface-2 touch-pan-y")}
      style={style}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      onPointerUp={onLeave}
    >
      {/* Fond d'attente pendant le chargement de l'image */}
      <div aria-hidden className={cn("absolute inset-0 bg-kl-surface", loaded ? "opacity-0" : "animate-pulse")} />
      {src ? (
        <Image
          src={src}
          alt={card ? `${card.name} (${card.number})` : ""}
          fill
          sizes={SIZES[size]}
          preload={preload}
          unoptimized={isLocalImageHost()}
          // Image déjà en mémoire (retour sur un onglet) : affichée d'un coup, sans fondu.
          ref={(el) => {
            if (el?.complete && el.naturalWidth > 0) el.style.transition = "none";
          }}
          onLoad={() => setLoaded(true)}
          className={cn("object-cover transition-opacity duration-200", loaded ? "opacity-100" : "opacity-0")}
          draggable={false}
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center p-2 text-center text-[13px] text-kl-text-2">{card?.name}</div>
      )}

      {hasShine ? (
        <>
          {/* Reflet clair qui suit le doigt */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 mix-blend-overlay transition-opacity"
            style={{
              opacity: "var(--shine-on)",
              background: `radial-gradient(circle at var(--mx) var(--my), ${tokenAlpha(GLARE_TOKEN, Math.min(1, shine.glare * 2))}, transparent 55%)`,
            }}
          />
          {/* Reflet holographique aux couleurs des raretés (Rare et au-dessus) */}
          {shine.holo > 0 ? (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 mix-blend-color-dodge"
              style={{
                opacity: `calc(${shine.holo} * var(--shine-on))`,
                backgroundImage: HOLO_GRADIENT,
                backgroundSize: "250% 250%",
                backgroundPosition: "var(--mx) var(--my)",
              }}
            />
          ) : null}
        </>
      ) : null}

      {isNew ? (
        <span className={cn("absolute left-[5%] top-[3.5%] rounded-kl-pill bg-kx-or font-semibold text-kx-sur-or", size === "lg" ? "px-2.5 py-1 text-sm" : "px-1.5 py-0.5 text-[12px] leading-tight")}>
          {T.carte.nouveau}
        </span>
      ) : null}
      {count && count > 1 ? (
        <span className={cn("absolute right-[5%] top-[3.5%] rounded-kl-pill bg-kl-bg/85 font-semibold text-kl-text tabular", size === "lg" ? "px-2.5 py-1 text-sm" : "px-1.5 py-0.5 text-[12px] leading-tight")}>
          {T.carte.exemplaires(count)}
        </span>
      ) : null}
    </div>
  );
}
