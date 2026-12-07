// Règles pures des mini-ligues PRONOS (P8), testées par tests/unit/pronos-ligues.test.ts.
// La base a le dernier mot (migration 17) : ces règles servent aux messages et à l'affichage.

export const MAX_MEMBRES_LIGUE = 200;

type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Nom d'une ligue : espaces de bord retirés, 1 à 60 caractères (comme la base). */
export function nomLigue(brut: unknown): Resultat<string> {
  const nom = typeof brut === "string" ? brut.trim() : "";
  if (nom.length < 1 || nom.length > 60) return { ok: false, erreur: "Nom de ligue : 1 à 60 caractères." };
  return { ok: true, valeur: nom };
}

/** Participants cochés dans le formulaire d'ajout : identifiants valides, sans doublon. */
export function participantsCoches(valeurs: readonly unknown[]): Resultat<string[]> {
  const ids = [...new Set(valeurs.filter((v): v is string => typeof v === "string" && UUID.test(v)))];
  if (ids.length === 0) return { ok: false, erreur: "Choisissez au moins un participant." };
  if (ids.length > MAX_MEMBRES_LIGUE) return { ok: false, erreur: `Une ligue compte au plus ${MAX_MEMBRES_LIGUE} membres.` };
  return { ok: true, valeur: ids };
}

/** Participants qu'on peut ajouter : actifs (ni exclus ni anonymisés), pas déjà membres. */
export function participantsAjoutables<T extends { id: string; user_id: string | null; excluded_at: string | null }>(
  participants: readonly T[],
  membres: ReadonlySet<string>,
): T[] {
  return participants.filter((p) => p.user_id !== null && p.excluded_at === null && !membres.has(p.id));
}

/** Phrase sur la période comptée par la ligue. */
export function periodeLigue(depuis: string | null, date: (iso: string) => string): string {
  return depuis === null
    ? "Points comptés depuis le début du concours."
    : `Points remis à zéro le ${date(depuis)} : seules comptent les questions verrouillées depuis.`;
}
