// Calculs du compte à rebours (composant src/components/game/countdown.tsx).
// Ce fichier n'importe rien : il est testé seul (tests/unit/countdown.test.ts).
//
// L'heure de référence est celle du serveur : l'horloge du téléphone peut être déréglée.
// Elle n'est PAS lue dans les données de la page, qui peuvent venir du cache du navigateur
// (jusqu'à 30 s, pages préparées à l'avance par le menu) : elle est mesurée par un appel
// frais à /heure, dont on retire la moitié du temps d'aller-retour.

/** Écart (ms) entre l'horloge du serveur et celle du téléphone, à partir d'une mesure. */
export function clockOffset(serverNowMs: number, sentAtMs: number, receivedAtMs: number): number {
  return serverNowMs - (sentAtMs + receivedAtMs) / 2;
}

/** Écart déduit de l'heure du serveur incluse dans la page (valable seulement si la page est fraîche). */
export function pageClockOffset(serverNowIso: string, deviceNowMs: number): number {
  return Date.parse(serverNowIso) - deviceNowMs;
}

/** Temps restant (ms) jusqu'à `target`, en heure du serveur. Négatif ou nul : l'échéance est passée. */
export function remainingMs(targetIso: string, deviceNowMs: number, offsetMs: number): number {
  return Date.parse(targetIso) - (deviceNowMs + offsetMs);
}

/** Délai minimal entre deux rechargements déclenchés par un compte à rebours (pas de boucle). */
export const REFRESH_GUARD_MS = 5_000;

/** Faut-il recharger la page ? Échéance passée, heure du serveur connue, pas de rechargement récent. */
export function shouldRefresh(leftMs: number, synced: boolean, lastRefreshAtMs: number | null, deviceNowMs: number): boolean {
  if (leftMs > 0 || !synced) return false;
  return lastRefreshAtMs === null || deviceNowMs - lastRefreshAtMs >= REFRESH_GUARD_MS;
}
