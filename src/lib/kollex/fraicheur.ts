// Fraîcheur des écrans de Kollex gardés dans le navigateur (docs/phases/plan-kollex-fluidite.md).
// Les onglets sont préparés à l'avance avec leurs données et s'affichent sans attendre ; ce
// fichier décide quand les relire. Il n'importe rien : testé seul (tests/unit/kollex-fraicheur.test.ts).

/**
 * Durée de vie d'un écran dans le navigateur (cacheLife, en secondes). Longue : un onglet
 * préparé reste disponible même après une pause ; EcranFrais relit les données trop vieilles.
 * Avec "use cache: private", rien n'est gardé sur le serveur d'une requête à l'autre.
 */
export const VIE_ECRAN = { stale: 1_800, revalidate: 1_800, expire: 3_600 };

/** Au-delà de cet âge, l'écran s'affiche tel quel, puis ses données sont relues sans squelette. */
export const AGE_MAX_MS = 60_000;

/**
 * Écart entre l'horloge du serveur et celle de l'appareil, d'après les heures du serveur reçues.
 * Une heure lue dans un écran gardé en mémoire est vieille, donc toujours trop petite : la plus
 * grande valeur vue est la plus juste.
 */
export function creerHorloge() {
  let ecart: number | null = null;
  return {
    /** Prend en compte une heure du serveur ; renvoie le meilleur écart connu (ms). */
    observer(heureServeur: string, maintenant: number): number {
      const vu = Date.parse(heureServeur) - maintenant;
      if (ecart === null || vu > ecart) ecart = vu;
      return ecart;
    },
    /** Repart d'une heure du serveur qui vient d'arriver (l'horloge de l'appareil a pu être réglée entre-temps). */
    recaler(heureServeur: string, maintenant: number): number {
      ecart = Date.parse(heureServeur) - maintenant;
      return ecart;
    },
  };
}

/** Horloge partagée par tous les écrans ouverts dans le navigateur. */
export const horloge = creerHorloge();

/** Âge (ms) d'un écran rendu à `renduA` (heure du serveur). */
export function ageEcran(renduA: string, maintenant: number, ecart: number): number {
  return maintenant + ecart - Date.parse(renduA);
}
