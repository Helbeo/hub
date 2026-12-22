"use client";

// Visite guidée du lancement de KOLLEX (retour de recette K7 de Lucas, 22/12/2026) : l'admin
// qui ouvre Kollex avant le lancement voit « Lance d'abord le jeu » et arrive ici par
// « Commencer la visite » (/kollex/admin/lancement?visite=1). Même aspect que la visite de
// l'administration (src/components/admin/visite-admin.tsx) : élément mis en lumière, carte
// d'explication (centrée si l'élément manque). Échap ou « Passer » ferme ;
// fermer ou terminer retire « ?visite » de l'adresse. Rien n'est retenu en base : la visite
// revient chaque fois que l'admin passe par l'écran d'attente, tant que le jeu n'est pas lancé.
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Compass, X } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { placer, type Zone } from "@/components/admin/visite-admin";
import { T } from "@/lib/kollex/textes";
import { cn } from "@/lib/utils";

type Etape = { id: string; cible: string; titre: string; texte: string };

/** Cibles : attribut data-visite (page de lancement, liens de la navigation de l'administration). */
const ETAPES: Etape[] = [
  { id: "intro", cible: "lancement-intro", ...T.visite.etapes.intro },
  { id: "verifications", cible: "lancement-verifications", ...T.visite.etapes.verifications },
  { id: "catalogue", cible: "/kollex/admin/catalogue", ...T.visite.etapes.catalogue },
  { id: "invitations", cible: "/admin/invitations", ...T.visite.etapes.invitations },
  { id: "lancer", cible: "lancement-bouton", ...T.visite.etapes.lancer },
];

const element = (cible: string) => document.querySelector<HTMLElement>(`[data-visite="${CSS.escape(cible)}"]`);

const rien = () => () => {};
const demandee = () => new URLSearchParams(window.location.search).get("visite") === "1";

export function VisiteLancement() {
  // Lue dans le navigateur (faux au rendu serveur et à l'hydratation : la page reste statique).
  const visite = useSyncExternalStore(rien, demandee, () => false);
  const [fermee, setFermee] = useState(false);
  const [n, setN] = useState(0);

  const fermer = useCallback(() => {
    setFermee(true);
    const url = new URL(window.location.href);
    url.searchParams.delete("visite");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  if (!visite || fermee) return null;
  return <Carte key={n} etapes={ETAPES} n={n} aller={setN} fermer={fermer} />;
}

function useZone(cible: string): Zone | null {
  const [zone, setZone] = useState<Zone | null>(null);
  useEffect(() => {
    let image = 0;
    const mesurer = () => {
      cancelAnimationFrame(image);
      image = requestAnimationFrame(() => {
        const r = element(cible)?.getBoundingClientRect();
        setZone(r && r.width > 0 ? { top: r.top, left: r.left, width: r.width, height: r.height } : null);
      });
    };
    element(cible)?.scrollIntoView({ block: "center" });
    mesurer();
    window.addEventListener("resize", mesurer);
    window.addEventListener("scroll", mesurer, true);
    return () => {
      cancelAnimationFrame(image);
      window.removeEventListener("resize", mesurer);
      window.removeEventListener("scroll", mesurer, true);
    };
  }, [cible]);
  return zone;
}

function Carte({ etapes, n, aller, fermer }: { etapes: Etape[]; n: number; aller: (m: number) => void; fermer: () => void }) {
  const etape = etapes[n]!;
  const derniere = n === etapes.length - 1;
  const zone = useZone(etape.cible);
  const carte = useRef<HTMLDivElement>(null);
  const titre = useId();
  const texte = useId();

  useEffect(() => carte.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const touche = (e: KeyboardEvent) => e.key === "Escape" && fermer();
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [fermer]);

  const position = zone ? placer(zone) : null;
  const MARGE = 6;

  return (
    <div className="print:hidden" data-testid="visite-lancement">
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
            {T.visite.etape(n + 1, etapes.length)}
          </span>
          <button
            type="button"
            onClick={fermer}
            className="-mr-2 inline-flex size-11 items-center justify-center rounded-kl-pill text-hub-muted hover:bg-hub-surface-2 hover:text-hub-text"
          >
            <X aria-hidden className="size-5" />
            <span className="sr-only">{T.visite.fermer}</span>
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
            <button type="button" onClick={fermer} className={buttonVariants({ variant: "ghost", size: "sm" })}>
              {T.visite.passer}
            </button>
          )}
          <div className="flex gap-2">
            {n > 0 ? (
              <button type="button" onClick={() => aller(n - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                {T.visite.precedent}
              </button>
            ) : null}
            <button type="button" onClick={() => (derniere ? fermer() : aller(n + 1))} className={buttonVariants({ size: "sm" })} data-testid="visite-suivant">
              {derniere ? T.visite.terminer : T.visite.suivant}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
