// Boîte à idées (migration 27) : règles de l'écran, sans dépendance à Next ni à Supabase,
// testées seules (tests/unit/idees.test.ts). La base reste seule juge (idees.*) : ces
// contrôles évitent seulement un aller-retour pour une saisie manifestement invalide.

export const TITRE_MIN = 3;
export const TITRE_MAX = 120;
export const DESCRIPTION_MAX = 1000;
export const REPONSE_MAX = 500;

export const STATUTS = ["nouvelle", "a_l_etude", "retenue", "realisee", "non_retenue"] as const;
export type Statut = (typeof STATUTS)[number];

/** Libellés des statuts, tels que les salariés les lisent. */
export const LIBELLES_STATUT: Record<Statut, string> = {
  nouvelle: "Nouvelle",
  a_l_etude: "À l'étude",
  retenue: "Retenue",
  realisee: "Réalisée",
  non_retenue: "Non retenue",
};

/** Statuts où l'on ne peut plus donner de nouveau soutien (même règle que idees.set_vote). */
export function soutienFerme(statut: Statut): boolean {
  return statut === "realisee" || statut === "non_retenue";
}

export type Idee = {
  id: string;
  title: string;
  description: string | null;
  status: Statut;
  response: string | null;
  status_at: string | null;
  created_at: string;
  author: string | null;
  mine: boolean;
  votes: number;
  voted: boolean;
};

export type ListeIdees = { estAdmin: boolean; idees: Idee[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function estUuid(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

export function estStatut(v: unknown): v is Statut {
  return typeof v === "string" && (STATUTS as readonly string[]).includes(v);
}

const texte = (v: unknown): string | null => (typeof v === "string" ? v : null);

/** Une idée renvoyée par la base (idees_private.idea_json) ; null si la forme est inattendue. */
export function lireIdee(v: unknown): Idee | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!estUuid(o.id) || typeof o.title !== "string" || !estStatut(o.status) || typeof o.created_at !== "string") return null;
  const votes = Number(o.votes);
  return {
    id: o.id,
    title: o.title,
    description: texte(o.description),
    status: o.status,
    response: texte(o.response),
    status_at: texte(o.status_at),
    created_at: o.created_at,
    author: texte(o.author),
    mine: o.mine === true,
    votes: Number.isInteger(votes) && votes >= 0 ? votes : 0,
    voted: o.voted === true,
  };
}

/** Réponse de idees.list_ideas ; null si la forme est inattendue. */
export function lireListe(v: unknown): ListeIdees | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.ideas)) return null;
  return { estAdmin: o.is_admin === true, idees: o.ideas.map(lireIdee).filter((i): i is Idee => i !== null) };
}

export type Tri = "soutiens" | "recentes";

/**
 * Ordre d'affichage. « Les plus soutenues » : soutiens décroissants, puis la plus récente ;
 * les idées réalisées ou non retenues passent après celles encore en jeu.
 * « Les plus récentes » : date de proposition décroissante.
 */
export function trier(idees: readonly Idee[], tri: Tri): Idee[] {
  const recente = (a: Idee, b: Idee) => b.created_at.localeCompare(a.created_at);
  if (tri === "recentes") return [...idees].sort(recente);
  return [...idees].sort(
    (a, b) => Number(soutienFerme(a.status)) - Number(soutienFerme(b.status)) || b.votes - a.votes || recente(a, b),
  );
}

/** Saisie d'une idée nettoyée, ou le message à afficher. */
export function verifierIdee(titre: unknown, description: unknown): { titre: string; description: string | null } | { erreur: string } {
  const t = typeof titre === "string" ? titre.trim() : "";
  const d = typeof description === "string" ? description.trim() : "";
  if (t.length < TITRE_MIN || t.length > TITRE_MAX) return { erreur: `Le titre doit faire entre ${TITRE_MIN} et ${TITRE_MAX} caractères.` };
  if (d.length > DESCRIPTION_MAX) return { erreur: "La description ne doit pas dépasser 1 000 caractères." };
  return { titre: t, description: d || null };
}

/** « 1 soutien », « 12 soutiens », « Aucun soutien ». */
export function libelleSoutiens(n: number): string {
  if (n <= 0) return "Aucun soutien";
  return `${n} soutien${n > 1 ? "s" : ""}`;
}

/** Date courte, heure de Paris (« 9 déc. 2026 »). */
export function dateCourte(iso: string): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}
