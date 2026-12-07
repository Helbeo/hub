// Annonce du CSE (migration 21) : règles communes au formulaire, à l'action et aux tests.
// La base applique les mêmes (platform.set_announcement) : 500 caractères au plus,
// espaces autour retirés, texte vide = effacer.

/** Longueur maximale du message, comme dans la base. */
export const ANNONCE_MAX = 500;

/** Texte tel que la base l'enregistrera : fins de ligne unifiées, blancs autour retirés. */
export function nettoyerAnnonce(texte: unknown): string {
  return String(texte ?? "").replace(/\r\n?/g, "\n").trim();
}

export type ValidationAnnonce = { ok: true; message: string } | { ok: false; erreur: string };

/** Message à publier (vide = effacer) ou erreur. */
export function validerAnnonce(texte: unknown): ValidationAnnonce {
  const message = nettoyerAnnonce(texte);
  if (message.length > ANNONCE_MAX) return { ok: false, erreur: `Le message ne doit pas dépasser ${ANNONCE_MAX} caractères.` };
  return { ok: true, message };
}
