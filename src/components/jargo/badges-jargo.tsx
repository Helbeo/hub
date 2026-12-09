"use client";

// Badges de JARGO (J3) : médailles (une couleur par famille, étoiles de palier), panneau
// « Mes badges » en grille, fiche d'un badge, et célébration quand un badge est débloqué.
// Les badges sont calculés par la base (jargo.get_summary) ; cet écran ne fait que les montrer.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  CalendarCheck,
  CloudRain,
  Crown,
  Flame,
  Gem,
  Hourglass,
  Lock,
  Star,
  Sunrise,
  Target,
  TrendingUp,
  Trophy,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { classeBouton } from "@/components/ecran-cse";
import { Carte } from "@/components/jargo/panneaux-jargo";
import { Modale } from "@/components/jargo/modales-jargo";
import {
  BADGES,
  CODES_BADGES,
  FAMILLE_BADGE,
  PALIER_BADGE,
  formaterJour,
  type BadgeObtenu,
  type CodeBadge,
} from "@/lib/jargo-regles";
import { cn } from "@/lib/utils";

export const ICONES: Record<CodeBadge, LucideIcon> = {
  premier: Trophy,
  un_coup: Target,
  dernier_coup: Hourglass,
  pas_trouve: CloudRain,
  mieux_50: TrendingUp,
  mieux_90: Crown,
  deux_coups: Zap,
  seul: Gem,
  leve_tot: Sunrise,
  serie_3: Flame,
  serie_7: Flame,
  serie_30: Flame,
  fidele_10: CalendarCheck,
  fidele_50: CalendarCheck,
  fidele_100: CalendarCheck,
};

const TAILLES = {
  s: { boite: "size-9", icone: "size-4", etoile: "size-2", compteur: "hidden" },
  m: { boite: "size-14", icone: "size-6", etoile: "size-2.5", compteur: "text-[11px] px-1.5 min-w-5 h-5" },
  l: { boite: "size-28", icone: "size-12", etoile: "size-4", compteur: "text-[13px] px-2 min-w-7 h-7" },
} as const;

/** Médaille d'un badge : disque en dégradé de sa famille, anneau, reflet, étoiles de palier. */
export function Medaille({
  code,
  obtenu,
  nombre = 0,
  taille = "m",
}: {
  code: CodeBadge;
  obtenu: boolean;
  nombre?: number;
  taille?: keyof typeof TAILLES;
}) {
  const Icone = ICONES[code];
  const f = FAMILLE_BADGE[code];
  const t = TAILLES[taille];
  const palier = PALIER_BADGE[code];
  const style: CSSProperties | undefined = obtenu
    ? {
        background: `radial-gradient(circle at 32% 24%, var(--jg-badge-reflet), transparent 42%), linear-gradient(150deg, var(--jg-badge-${f}) 10%, var(--jg-badge-${f}-2) 90%)`,
        boxShadow: `inset 0 -3px 0 var(--jg-badge-creux), inset 0 2px 0 var(--jg-badge-reflet), 0 6px 14px -4px color-mix(in srgb, var(--jg-badge-${f}-2) 70%, transparent)`,
      }
    : undefined;
  return (
    <span aria-hidden className={cn("relative inline-flex shrink-0 items-center justify-center rounded-full", t.boite, !obtenu && "border-2 border-dashed border-kl-line-strong bg-kl-surface-2")} style={style}>
      {obtenu ? <span className="absolute inset-[11%] rounded-full border-2 border-jg-badge-on/40" /> : null}
      <Icone className={cn("relative", t.icone, obtenu ? "text-jg-badge-on drop-shadow-sm" : "text-kl-muted opacity-60")} strokeWidth={2.25} />
      {!obtenu && taille !== "s" ? (
        <span
          className={cn(
            "absolute -right-0.5 flex size-5 items-center justify-center rounded-full border border-kl-line bg-kl-surface text-kl-muted",
            palier ? "-top-0.5" : "-bottom-0.5",
          )}
        >
          <Lock className="size-2.5" strokeWidth={2.5} />
        </span>
      ) : null}
      {obtenu && nombre > 1 && taille !== "s" ? (
        <span className={cn("absolute -top-1 -right-1.5 flex items-center justify-center rounded-full bg-kl-text font-bold text-kl-bg ring-2 ring-kl-surface", t.compteur)}>
          ×{nombre}
        </span>
      ) : null}
      {palier && taille !== "s" ? (
        <span className="absolute -bottom-1.5 left-1/2 flex -translate-x-1/2 gap-px rounded-full bg-kl-surface px-1 py-0.5 shadow-sm ring-1 ring-kl-line">
          {[1, 2, 3].map((n) => (
            <Star
              key={n}
              className={cn(t.etoile, n <= palier ? (obtenu ? "fill-jg-mal text-jg-mal" : "fill-kl-muted/50 text-kl-muted/50") : "text-kl-line-strong")}
              strokeWidth={2.5}
            />
          ))}
        </span>
      ) : null}
    </span>
  );
}

function decrireBadge(code: CodeBadge, b: BadgeObtenu | undefined): string {
  return `${BADGES[code].nom} : ${b ? `obtenu ${b.nombre} fois, dernière fois le ${formaterJour(b.dernierJour)}` : "pas encore obtenu"}. ${BADGES[code].description}`;
}

/** « Mes badges » : progression, puis grille de médailles (obtenues d'abord). Un badge touché ouvre sa fiche. */
export function PanneauBadges({ badges, jour }: { badges: readonly BadgeObtenu[]; jour: string }) {
  const obtenus = new Map(badges.map((b) => [b.code, b]));
  const [fiche, setFiche] = useState<CodeBadge | null>(null);
  const part = Math.round((obtenus.size / CODES_BADGES.length) * 100);
  const b = fiche ? obtenus.get(fiche) : undefined;
  return (
    <Carte titre="Mes badges" testId="jargo-badges">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-kl-text-2">
            <strong className="font-display text-[20px] font-extrabold text-kl-text">{obtenus.size}</strong> sur {CODES_BADGES.length} débloqués
          </span>
          <span className="text-[12px] font-semibold text-kl-muted">{part} %</span>
        </div>
        <div
          role="progressbar"
          aria-label="Badges débloqués"
          aria-valuemin={0}
          aria-valuemax={CODES_BADGES.length}
          aria-valuenow={obtenus.size}
          className="h-2 overflow-hidden rounded-full bg-kl-surface-2"
        >
          <div
            className="h-full rounded-full"
            style={{ width: `${part}%`, background: "linear-gradient(90deg, var(--jg-badge-classement), var(--jg-badge-classement-2))" }}
          />
        </div>
      </div>
      <ul className="grid grid-cols-3 gap-x-1 gap-y-3 pt-1 sm:grid-cols-5 lg:grid-cols-3">
        {/* Obtenus d'abord, puis les autres, chacun dans l'ordre du catalogue. */}
        {[...CODES_BADGES]
          .sort((x, y) => Number(obtenus.has(y)) - Number(obtenus.has(x)))
          .map((code) => {
            const o = obtenus.get(code);
            const nouveau = o?.dernierJour === jour;
            return (
              <li key={code} data-obtenu={o ? "oui" : "non"}>
                <button
                  type="button"
                  onClick={() => setFiche(code)}
                  aria-label={decrireBadge(code, o)}
                  title={BADGES[code].description}
                  className="group flex w-full flex-col items-center gap-2.5 rounded-kl-control px-1 pt-2 pb-1.5 transition-colors hover:bg-kl-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus"
                >
                  <span className="transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-105">
                    <Medaille code={code} obtenu={!!o} nombre={o?.nombre} />
                  </span>
                  <span aria-hidden className={cn("text-center text-[12px] leading-tight font-semibold", o ? "text-kl-text" : "text-kl-muted")}>
                    {BADGES[code].nom}
                  </span>
                  {nouveau ? (
                    <span
                      aria-hidden
                      className="-mt-1.5 rounded-full px-1.5 py-px text-[10px] font-bold tracking-wide text-jg-badge-on uppercase"
                      style={{ background: "var(--jg-badge-classement-2)" }}
                    >
                      Nouveau
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
      </ul>
      <p className="text-[12px] text-kl-muted">Touchez un badge pour voir comment l&apos;obtenir.</p>
      <Modale ouverte={fiche !== null} onFermer={() => setFiche(null)} titre={fiche ? BADGES[fiche].nom : ""} testId="jargo-fiche-badge">
        {fiche ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <Medaille code={fiche} obtenu={!!b} nombre={b?.nombre} taille="l" />
            <p className="text-kl-text-2">{BADGES[fiche].description}</p>
            <p className={cn("text-sm font-semibold", b ? "text-jg-bien" : "text-kl-muted")}>
              {b
                ? `Obtenu ${b.nombre > 1 ? `${b.nombre} fois` : "une fois"}, dernière fois le ${formaterJour(b.dernierJour)}.`
                : "Pas encore obtenu."}
            </p>
          </div>
        ) : null}
      </Modale>
    </Carte>
  );
}

/** Fin de partie : les badges gagnés aujourd'hui, en petites médailles. */
export function BadgesGagnes({ codes }: { codes: readonly CodeBadge[] }) {
  if (!codes.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-center text-[12px] font-bold tracking-wide text-kl-muted uppercase lg:text-left">
        {codes.length > 1 ? "Badges gagnés aujourd'hui" : "Badge gagné aujourd'hui"}
      </p>
      <ul className="flex flex-wrap justify-center gap-2 lg:justify-start">
        {codes.map((code) => (
          <li key={code} className="flex items-center gap-2 rounded-full border border-kl-line bg-kl-bg py-1 pr-3 pl-1">
            <Medaille code={code} obtenu taille="s" />
            <span className="text-[13px] font-semibold text-kl-text">{BADGES[code].nom}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Célébration : fenêtre ouverte quand un ou plusieurs badges viennent d'être débloqués.
// -----------------------------------------------------------------------------

const COULEURS_CONFETTIS = [
  "var(--jg-badge-exploit)",
  "var(--jg-badge-classement)",
  "var(--jg-badge-serie)",
  "var(--jg-badge-fidelite)",
  "var(--jg-mal)",
  "var(--jg-bien)",
];

/** Pseudo-hasard stable (même rendu serveur et navigateur). */
const hasard = (n: number) => {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

const CONFETTIS = Array.from({ length: 36 }, (_, i) => {
  const angle = (i / 36) * Math.PI * 2 + hasard(i) * 0.4;
  const distance = 110 + hasard(i + 50) * 120;
  return {
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance * 0.75 - 40,
    chute: 140 + hasard(i + 100) * 120,
    rotation: (hasard(i + 150) - 0.5) * 720,
    largeur: 6 + Math.round(hasard(i + 200) * 5),
    rond: i % 3 === 0,
    couleur: COULEURS_CONFETTIS[i % COULEURS_CONFETTIS.length],
    delai: hasard(i + 250) * 0.15,
  };
});

function Confettis() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[9.5rem] z-10 flex justify-center">
      {CONFETTIS.map((c, i) => (
        <motion.span
          key={i}
          className={cn("absolute", c.rond ? "rounded-full" : "rounded-[2px]")}
          style={{ width: c.largeur, height: c.rond ? c.largeur : c.largeur * 1.6, background: c.couleur }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 0.4 }}
          animate={{ x: [0, c.x, c.x * 1.1], y: [0, c.y, c.y + c.chute], opacity: [1, 1, 0], rotate: c.rotation, scale: 1 }}
          transition={{ duration: 1.9, delay: 0.2 + c.delai, ease: ["easeOut", "easeIn"], times: [0, 0.35, 1] }}
        />
      ))}
    </div>
  );
}

/** Médaille qui apparaît, avec un halo de rayons qui tourne derrière. */
function MedailleAnimee({ code, index, grande, calme }: { code: CodeBadge; index: number; grande: boolean; calme: boolean }) {
  const f = FAMILLE_BADGE[code];
  return (
    <div className="relative flex items-center justify-center">
      {grande ? (
        <motion.span
          aria-hidden
          className="absolute size-56 rounded-full opacity-70"
          style={{
            background: `repeating-conic-gradient(from 0deg, color-mix(in srgb, var(--jg-badge-${f}) 45%, transparent) 0deg 10deg, transparent 10deg 24deg)`,
            maskImage: "radial-gradient(circle, black 30%, transparent 70%)",
            WebkitMaskImage: "radial-gradient(circle, black 30%, transparent 70%)",
          }}
          initial={{ scale: 0.3, opacity: 0 }}
          animate={calme ? { scale: 1, opacity: 0.7 } : { scale: 1, opacity: 0.7, rotate: 360 }}
          transition={calme ? { duration: 0.2 } : { scale: { duration: 0.6 }, opacity: { duration: 0.6 }, rotate: { duration: 14, repeat: Infinity, ease: "linear" } }}
        />
      ) : null}
      <motion.span
        aria-hidden
        className="absolute rounded-full blur-2xl"
        style={{ width: grande ? 140 : 72, height: grande ? 140 : 72, background: `var(--jg-badge-${f})` }}
        initial={{ opacity: 0 }}
        animate={calme ? { opacity: 0.35 } : { opacity: [0.25, 0.55, 0.25] }}
        transition={calme ? { duration: 0.2 } : { duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.span
        className="relative"
        initial={calme ? { opacity: 0 } : { scale: 0, rotate: -35, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={calme ? { duration: 0.2 } : { type: "spring", stiffness: 260, damping: 14, delay: 0.15 + index * 0.18 }}
      >
        <Medaille code={code} obtenu taille={grande ? "l" : "m"} />
      </motion.span>
    </div>
  );
}

/**
 * Fenêtre « Badge débloqué ! ». Ouverte quand `codes` n'est pas vide ; `onFermer` est appelé par
 * le bouton, Échap ou un clic à côté. Animations réduites si le système le demande.
 */
export function CelebrationBadges({ codes, onFermer }: { codes: readonly CodeBadge[]; onFermer: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const calme = useReducedMotion() ?? false;
  const ouverte = codes.length > 0;
  // Contenu figé pendant la fermeture, pour que la fenêtre ne se vide pas avant de disparaître.
  const [affiches, setAffiches] = useState<readonly CodeBadge[]>(codes);
  if (ouverte && affiches !== codes) setAffiches(codes);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (ouverte && !d.open) d.showModal();
    if (!ouverte && d.open) d.close();
  }, [ouverte]);
  const seul = affiches.length === 1;
  return (
    <dialog
      ref={ref}
      aria-labelledby="jargo-celebration-titre"
      data-testid="jargo-celebration"
      onClose={onFermer}
      onClick={(e) => {
        if (e.target === e.currentTarget) onFermer();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md overflow-hidden rounded-kl-panel border border-kl-line bg-kl-surface p-0 text-kl-text backdrop:bg-kl-bg/85 backdrop:backdrop-blur-sm"
    >
      {ouverte ? (
        <div key={affiches.join(",")} className="relative flex flex-col items-center gap-5 px-6 pt-7 pb-6 text-center">
          <motion.p
            initial={{ y: -8, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.3 }}
            className="rounded-full px-3 py-1 text-[12px] font-bold tracking-[0.12em] text-jg-badge-on uppercase"
            style={{ background: "linear-gradient(90deg, var(--jg-badge-classement), var(--jg-badge-classement-2))" }}
          >
            {seul ? "Nouveau badge" : `${affiches.length} nouveaux badges`}
          </motion.p>
          <h2 id="jargo-celebration-titre" className="sr-only">
            {seul ? `Badge débloqué : ${BADGES[affiches[0]].nom}` : `${affiches.length} badges débloqués`}
          </h2>
          {seul ? (
            <>
              <div className="flex h-48 items-center justify-center">
                <MedailleAnimee code={affiches[0]} index={0} grande calme={calme} />
              </div>
              <motion.div
                initial={{ y: 10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.35, delay: calme ? 0 : 0.45 }}
                className="flex flex-col gap-1.5"
              >
                <p aria-hidden className="font-display text-[28px] leading-[1.1] font-extrabold">
                  {BADGES[affiches[0]].nom}
                </p>
                <p className="text-kl-text-2">{BADGES[affiches[0]].description}</p>
              </motion.div>
            </>
          ) : (
            <ul className="flex w-full flex-col gap-3 pt-2">
              {affiches.map((code, i) => (
                <motion.li
                  key={code}
                  initial={{ x: -12, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  transition={{ duration: 0.3, delay: calme ? 0 : 0.15 + i * 0.18 }}
                  className="flex items-center gap-4 rounded-kl-control bg-kl-bg p-3 text-left"
                >
                  <MedailleAnimee code={code} index={i} grande={false} calme={calme} />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-display text-[17px] leading-tight font-bold">{BADGES[code].nom}</span>
                    <span className="text-[13px] leading-snug text-kl-text-2">{BADGES[code].description}</span>
                  </span>
                </motion.li>
              ))}
            </ul>
          )}
          <button type="button" autoFocus onClick={onFermer} className={cn(classeBouton, "relative")}>
            Super !
          </button>
          {/* Par-dessus la médaille, sous les clics (pointer-events-none). */}
          {calme ? null : <Confettis />}
        </div>
      ) : null}
    </dialog>
  );
}
