"use client";

// Écran de Kollex préparé à l'avance par le menu (docs/phases/plan-kollex-fluidite.md) : il
// s'affiche tout de suite, depuis la mémoire du navigateur. À chaque affichage :
//  - le joueur vient de modifier ses données (paquet ouvert, pioche, échange…) : l'écran gardé
//    est faux, on montre `attente` jusqu'aux nouvelles données ;
//  - données de plus d'une minute : l'écran reste affiché, et se met à jour en arrière-plan.
import { startTransition, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AGE_MAX_MS, ageEcran, horloge } from "@/lib/kollex/fraicheur";

let modifie = false;
/** Dernière relecture demandée : une par minute au plus, même si l'horloge de l'appareil change. */
let relueA: number | null = null;

/** À appeler après une action réussie du joueur qui n'est pas suivie de router.refresh(). */
export function signalerModification() {
  modifie = true;
}

export function EcranFrais({ renduA, attente, children }: { renduA: string; attente: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const precedent = useRef<string | null>(null);
  const [perime, setPerime] = useState<string | null>(null);

  // Avant l'affichage (layout effect) : un écran périmé n'apparaît jamais, même un instant.
  // Rejoué quand Next.js réaffiche une page gardée cachée (React <Activity>).
  useLayoutEffect(() => {
    const maintenant = Date.now();
    // `renduA` change alors que l'écran est affiché : les données viennent d'arriver du serveur.
    const arrive = precedent.current !== null && precedent.current !== renduA;
    precedent.current = renduA;
    const ecart = arrive ? horloge.recaler(renduA, maintenant) : horloge.observer(renduA, maintenant);
    if (modifie) {
      modifie = false;
      // Voulu : cet état dépend d'une mémoire hors de React, lue au moment de l'affichage.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPerime(renduA);
    } else {
      const recente = relueA !== null && Math.abs(maintenant - relueA) < AGE_MAX_MS;
      if (recente || ageEcran(renduA, maintenant, ecart) <= AGE_MAX_MS) return;
    }
    relueA = maintenant;
    startTransition(() => router.refresh());
  }, [renduA, router]);

  return perime === renduA ? attente : children;
}
