"use client";

// Visite guidée de l'administration (migration 24) : à la première connexion d'un admin,
// une carte explique chaque menu, page après page, en mettant le menu en lumière.
// « Passer la visite » ou « Terminer » : la base retient que la visite est faite
// (terminerVisiteAdmin → finish_admin_tour) et elle ne revient plus ; « Visite guidée »
// (navigation de l'administration) la relance.
// Pendant la visite, l'étape en cours est gardée dans l'onglet (sessionStorage) pour
// suivre d'une page à l'autre. Étapes et règle de démarrage : src/lib/visite-admin-regles.ts.
// Rendu seulement dans le navigateur (aucun écart d'hydratation, aucun contenu au rendu serveur).
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Compass, X } from "lucide-react";
import { terminerVisiteAdmin } from "@/app/actions";
import { buttonVariants } from "@/components/ui/button";
import { CIBLE_RELANCE, VISITE_FINIE, etapeAffichee, type EtapeVisite } from "@/lib/visite-admin-regles";
import { cn } from "@/lib/utils";

const CLE = "hub-visite-admin";
const EVENEMENT = "hub-visite-admin";
const SERVEUR = "serveur";

function lire(): string | null {
  try {
    return window.sessionStorage.getItem(CLE);
  } catch {
    return null;
  }
}

function ecrire(valeur: string) {
  try {
    window.sessionStorage.setItem(CLE, valeur);
  } catch {
    // Stockage indisponible (navigation privée stricte) : la visite suit quand même cette page.
  }
  window.dispatchEvent(new Event(EVENEMENT));
}

function abonner(rappel: () => void) {
  window.addEventListener(EVENEMENT, rappel);
  window.addEventListener("storage", rappel);
  return () => {
    window.removeEventListener(EVENEMENT, rappel);
    window.removeEventListener("storage", rappel);
  };
}

/** Valeur gardée dans l'onglet ; « serveur » pendant le rendu serveur et l'hydratation. */
function useGarde() {
  return useSyncExternalStore(abonner, lire, () => SERVEUR);
}

export type Zone = { top: number; left: number; width: number; height: number };

/** Position de l'élément mis en lumière, suivie au redimensionnement et au défilement. */
function useZone(cible: string | null): Zone | null {
  const [zone, setZone] = useState<Zone | null>(null);
  useEffect(() => {
    if (!cible) return;
    let image = 0;
    const mesurer = () => {
      cancelAnimationFrame(image);
      image = requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(`[data-visite="${CSS.escape(cible)}"]`);
        const r = el?.getBoundingClientRect();
        setZone(r && r.width > 0 ? { top: r.top, left: r.left, width: r.width, height: r.height } : null);
      });
    };
    document.querySelector(`[data-visite="${CSS.escape(cible)}"]`)?.scrollIntoView({ block: "nearest" });
    mesurer();
    window.addEventListener("resize", mesurer);
    window.addEventListener("scroll", mesurer, true);
    return () => {
      cancelAnimationFrame(image);
      window.removeEventListener("resize", mesurer);
      window.removeEventListener("scroll", mesurer, true);
      setZone(null);
    };
  }, [cible]);
  return cible ? zone : null;
}

export function VisiteAdmin({ etapes, aFaire }: { etapes: EtapeVisite[]; aFaire: boolean }) {
  const garde = useGarde();
  const page = usePathname();
  // Fermée dans ce composant dès « Passer » ou « Terminer », quoi que garde l'onglet.
  const [fermee, setFermee] = useState(false);
  if (garde === SERVEUR || fermee) return null;
  const n = etapeAffichee(etapes, page, garde, aFaire);
  if (n === null) return null;
  return <Carte key={n} etapes={etapes} n={n} onFin={() => setFermee(true)} />;
}

function Carte({ etapes, n, onFin }: { etapes: EtapeVisite[]; n: number; onFin: () => void }) {
  const router = useRouter();
  const etape = etapes[n]!;
  const derniere = n === etapes.length - 1;
  const zone = useZone(etape.cible);
  const carte = useRef<HTMLDivElement>(null);
  const titre = useId();
  const texte = useId();

  // Focus sur la carte à chaque étape (lecteurs d'écran, clavier).
  useEffect(() => carte.current?.focus({ preventScroll: true }), []);

  const aller = useCallback(
    (m: number) => {
      ecrire(String(m));
      if (etapes[m]!.page !== etapes[n]!.page) router.push(etapes[m]!.page);
    },
    [etapes, n, router],
  );

  const finir = useCallback(() => {
    onFin();
    ecrire(VISITE_FINIE);
    void terminerVisiteAdmin().catch(() => {});
  }, [onFin]);

  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") finir();
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [finir]);

  // Sur ordinateur, la carte se place sous l'élément mis en lumière (ou au-dessus s'il
  // est trop bas) ; sur téléphone, elle reste en bas de l'écran.
  const position = zone ? placer(zone) : null;
  const MARGE = 6;

  return (
    <div className="print:hidden" data-testid="visite-admin">
      {/* Fond : assombrit la page et bloque les clics pendant la visite. */}
      <div aria-hidden className={cn("fixed inset-0 z-40", !zone && "bg-hub-text/45")} />
      {zone ? (
        <div
          aria-hidden
          className="visite-lumiere pointer-events-none fixed z-40 rounded-kl-control"
          style={{ top: zone.top - MARGE, left: zone.left - MARGE, width: zone.width + 2 * MARGE, height: zone.height + 2 * MARGE }}
        />
      ) : null}
      <div
        ref={carte}
        role="dialog"
        aria-labelledby={titre}
        aria-describedby={texte}
        tabIndex={-1}
        data-etape={etape.id}
        style={position ?? undefined}
        className={cn(
          "fixed inset-x-3 bottom-3 z-50 flex flex-col gap-3 rounded-hub-card border border-hub-line bg-hub-surface p-5 text-hub-text shadow-hub-hover outline-none animate-in fade-in slide-in-from-bottom-2 duration-200 motion-reduce:animate-none",
          "sm:inset-x-auto sm:bottom-auto sm:w-[380px]",
          position ? "sm:top-(--visite-haut) sm:left-(--visite-gauche)" : "sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2",
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-kl-pill bg-hub-mint-soft px-2.5 py-1 text-xs font-semibold text-hub-mint-text">
            <Compass aria-hidden className="size-3.5" />
            Visite guidée · {n + 1} / {etapes.length}
          </span>
          <button
            type="button"
            onClick={finir}
            className="-mr-2 inline-flex size-11 items-center justify-center rounded-kl-pill text-hub-muted hover:bg-hub-surface-2 hover:text-hub-text"
          >
            <X aria-hidden className="size-5" />
            <span className="sr-only">Fermer la visite</span>
          </button>
        </div>
        <h2 id={titre} className="font-display text-xl leading-tight font-bold">
          {etape.titre}
        </h2>
        <p id={texte} className="text-[15px] leading-relaxed text-hub-text-2">
          {etape.texte}
        </p>
        <ol aria-hidden className="flex gap-1.5">
          {etapes.map((e, i) => (
            <li key={e.id} className={cn("h-1.5 rounded-kl-pill transition-all", i === n ? "w-6 bg-hub-mint-strong" : "w-1.5 bg-hub-line-strong")} />
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {derniere ? (
            <span />
          ) : (
            <button type="button" onClick={finir} className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Passer la visite
            </button>
          )}
          <div className="flex gap-2">
            {n > 0 ? (
              <button type="button" onClick={() => aller(n - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                Précédent
              </button>
            ) : null}
            {derniere ? (
              <button type="button" onClick={finir} className={buttonVariants({ size: "sm" })}>
                Terminer
              </button>
            ) : (
              <button type="button" onClick={() => aller(n + 1)} className={buttonVariants({ size: "sm" })}>
                {n === 0 ? "Commencer" : "Suivant"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const LARGEUR = 380;
const HAUTEUR = 280;

/** Variables de position de la carte (ordinateur) : sous la zone, ou au-dessus si elle est basse. */
export function placer(z: Zone): React.CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const gauche = Math.max(16, Math.min(z.left + z.width / 2 - LARGEUR / 2, vw - LARGEUR - 16));
  const dessous = z.top + z.height + 16;
  const haut = dessous + HAUTEUR > vh ? Math.max(16, z.top - HAUTEUR - 16) : dessous;
  return { "--visite-haut": `${haut}px`, "--visite-gauche": `${gauche}px` } as React.CSSProperties;
}

/** Bouton « Visite guidée » de la navigation de l'administration : relance la visite. */
export function RelancerVisite() {
  const router = useRouter();
  return (
    <button
      type="button"
      data-visite={CIBLE_RELANCE}
      onClick={() => {
        ecrire("0");
        router.push("/");
      }}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-kl-control px-3 text-kl-text-2 underline-offset-4 hover:bg-kl-surface-2 hover:text-kl-text hover:underline"
    >
      <Compass aria-hidden className="size-4" />
      Visite guidée
    </button>
  );
}
