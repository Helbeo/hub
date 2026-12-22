"use client";

// Compte à rebours jusqu'à une heure donnée par le serveur (minuit, heure de Paris).
// Référence : l'heure du serveur incluse dans les pages. Un écran peut venir de la mémoire du
// navigateur : on garde la mesure la plus juste (src/lib/kollex/fraicheur.ts).
// L'horloge du téléphone, même déréglée, n'est donc pas utilisée telle quelle.
// À zéro, la page est rechargée pour afficher le nouveau paquet.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { remainingMs, shouldRefresh } from "@/lib/kollex/countdown";
import { horloge } from "@/lib/kollex/fraicheur";
import { formatRemaining } from "@/lib/kollex/paris-time";
import { T } from "@/lib/kollex/textes";

// Textes possibles (une fonction ne peut pas être transmise par le serveur).
const FORMATS = {
  prochainPaquet: T.accueil.prochainPaquet,
  prochainePioche: T.pioche.prochaine,
  prochaineOffre: T.echanges.prochaineOffre,
  expireDans: T.echanges.expireDans,
} as const;

/** Dernier rechargement déclenché par un compte à rebours (garde-fou contre les boucles). */
let lastRefreshAt: number | null = null;

export function Countdown({ target, serverNow, text }: { target: string; serverNow: string; text: keyof typeof FORMATS }) {
  const format = FORMATS[text];
  const router = useRouter();
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    const offset = horloge.observer(serverNow, Date.now());
    const tick = () => {
      const now = Date.now();
      const left = remainingMs(target, now, offset);
      setRemaining(left);
      if (shouldRefresh(left, true, lastRefreshAt, now)) {
        lastRefreshAt = now;
        router.refresh();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [target, serverNow, router]);

  // Avant l'hydratation : durée calculée sur l'heure du serveur (pas de saut d'affichage).
  const ms = remaining ?? Date.parse(target) - Date.parse(serverNow);
  return (
    <span className="tabular-nums" data-testid="countdown" data-remaining-ms={Math.round(ms)} suppressHydrationWarning>
      {format(formatRemaining(ms))}
    </span>
  );
}
