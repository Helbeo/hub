// Règles d'affichage de PRONOS (P4a), sans dépendance à Next ni à Supabase :
// testées seules (tests/unit/pronos.test.ts). La base reste seule juge : ces règles
// ne servent qu'à présenter l'écran (saisie ouverte ou close) ; save_prediction
// refuse de toute façon une saisie après le verrouillage (horloge du serveur).

export const FUSEAU = "Europe/Paris";

export type TypeQuestion = "score" | "choix" | "oui_non" | "nombre";

/** Équipe du catalogue (nom générique, code de drapeau libre de droits). */
export type Equipe = { name: string; flag: string | null };

/** Match du catalogue lié à une question de score. */
export type MatchLu = {
  kickoff_at: string;
  status: "prevu" | "en_cours" | "termine" | "reporte" | "annule";
  home_score: number | null;
  away_score: number | null;
  home_label: string | null;
  away_label: string | null;
  stage: { name: string } | null;
  home: Equipe | null;
  away: Equipe | null;
};

/** Question telle que lue sous RLS, avec son match et ses choix. */
export type QuestionLue = {
  id: string;
  kind: TypeQuestion;
  label: string | null;
  locks_at: string | null;
  status: "ouverte" | "resolue" | "annulee";
  position: number;
  points: number;
  revealed_at: string | null;
  match: MatchLu | null;
  /** Match d'une question « Qui se qualifie ? ». */
  about: { kickoff_at: string; status: MatchLu["status"] } | null;
  choix: { id: string; label: string; position: number }[];
};

/** Pronostic de l'utilisateur (son propre contenu est toujours lisible). */
export type PronoLu = {
  question_id: string;
  home_score: number | null;
  away_score: number | null;
  choice_id: string | null;
  number_value: number | null;
  bool_value: boolean | null;
  points: number | null;
  is_default: boolean;
};

export type EtatSaisie =
  | { ouverte: true; verrouillage: string }
  | { ouverte: false; raison: "affiche" | "close" | "annulee" | "reportee" };

/** Instant de verrouillage : coup d'envoi du match, sinon locks_at (même règle que question_lock_at). */
export function instantVerrouillage(q: QuestionLue): string | null {
  return q.match?.kickoff_at ?? q.locks_at;
}

/**
 * Saisie ouverte ou close, comme pronos_private.question_closed (P1, P3) :
 * close si révélée, verrouillage passé, question non ouverte, match (ou match de
 * « Qui se qualifie ? ») qui n'est plus « prevu » ; affiche inconnue : pas encore ouverte.
 */
export function etatSaisie(q: QuestionLue, maintenant: Date): EtatSaisie {
  if (q.status === "annulee") return { ouverte: false, raison: "annulee" };
  const verrouillage = instantVerrouillage(q);
  const passe = verrouillage !== null && maintenant.getTime() >= new Date(verrouillage).getTime();
  const statutMatch = q.match?.status ?? q.about?.status ?? null;
  if (q.revealed_at !== null || passe || q.status !== "ouverte" || verrouillage === null) return { ouverte: false, raison: "close" };
  if (statutMatch !== null && statutMatch !== "prevu") {
    return { ouverte: false, raison: statutMatch === "reporte" || statutMatch === "annule" ? "reportee" : "close" };
  }
  if (q.match && (q.match.home === null || q.match.away === null)) return { ouverte: false, raison: "affiche" };
  return { ouverte: true, verrouillage };
}

/** Intitulé d'une question : l'affiche pour un match, le libellé sinon. */
export function intitule(q: QuestionLue): string {
  if (q.match) return `${nomEquipe(q.match.home, q.match.home_label)} – ${nomEquipe(q.match.away, q.match.away_label)}`;
  return q.label ?? "Question";
}

export function nomEquipe(equipe: Equipe | null, repli: string | null): string {
  return equipe?.name ?? repli ?? "À déterminer";
}

/** Drapeau en émoji pour un code ISO à 2 lettres (« fr » → 🇫🇷) ; rien sinon (gb-eng…). */
export function drapeau(code: string | null | undefined): string {
  if (!code || !/^[a-z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/** « sam. 13 juin, 21:00 », heure de Paris. */
export function dateCoupEnvoi(iso: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: FUSEAU,
    weekday: "short",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** Réponse résumée d'un pronostic (« 2 – 1 », « Oui », le choix…). */
export function resumeProno(q: QuestionLue, p: PronoLu): string {
  if (p.home_score !== null && p.away_score !== null) return `${p.home_score} – ${p.away_score}`;
  if (p.choice_id !== null) return q.choix.find((c) => c.id === p.choice_id)?.label ?? "—";
  if (p.bool_value !== null) return p.bool_value ? "Oui" : "Non";
  if (p.number_value !== null) return new Intl.NumberFormat("fr-FR").format(p.number_value);
  return "—";
}

/** Questions à pronostiquer : saisie ouverte et aucun prono de l'utilisateur. */
export function aFaire(questions: readonly QuestionLue[], pronos: readonly PronoLu[], maintenant: Date): QuestionLue[] {
  const faites = new Set(pronos.map((p) => p.question_id));
  return questions.filter((q) => etatSaisie(q, maintenant).ouverte && !faites.has(q.id));
}

/** Tri : par instant de verrouillage, puis position dans le concours. */
export function trierQuestions<T extends QuestionLue>(questions: readonly T[]): T[] {
  return [...questions].sort((a, b) => {
    const ta = instantVerrouillage(a);
    const tb = instantVerrouillage(b);
    const d = (ta ? new Date(ta).getTime() : Infinity) - (tb ? new Date(tb).getTime() : Infinity);
    return d !== 0 ? d : a.position - b.position;
  });
}

// -----------------------------------------------------------------------------
// Saisie : valeurs envoyées par l'écran, contrôlées avant l'appel à la base
// -----------------------------------------------------------------------------
export type EntreeProno =
  | { questionId: string; type: "score"; domicile: number; exterieur: number; reglement?: number }
  | { questionId: string; type: "choix"; choix: string; reglement?: number }
  | { questionId: string; type: "oui_non"; valeur: boolean; reglement?: number }
  | { questionId: string; type: "nombre"; valeur: number; reglement?: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ParametresSaisie = {
  p_question_id: string;
  p_home: number | null;
  p_away: number | null;
  p_choice_id: string | null;
  p_number: number | null;
  p_bool: boolean | null;
  p_accept_rules_version: number | null;
};

/** Paramètres de pronos.save_prediction, ou une erreur si la saisie est mal formée. */
export function parametresSaisie(e: EntreeProno): { ok: true; params: ParametresSaisie } | { ok: false; erreur: string } {
  const invalide = { ok: false, erreur: "Réponse invalide." } as const;
  if (!e || typeof e !== "object" || typeof e.questionId !== "string" || !UUID.test(e.questionId)) return invalide;
  const reglement = e.reglement === undefined ? null : e.reglement;
  if (reglement !== null && !(Number.isInteger(reglement) && reglement >= 1)) return invalide;
  const base = { p_question_id: e.questionId, p_home: null, p_away: null, p_choice_id: null, p_number: null, p_bool: null, p_accept_rules_version: reglement };
  const score = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 99;
  switch (e.type) {
    case "score":
      return score(e.domicile) && score(e.exterieur) ? { ok: true, params: { ...base, p_home: e.domicile, p_away: e.exterieur } } : invalide;
    case "choix":
      return typeof e.choix === "string" && UUID.test(e.choix) ? { ok: true, params: { ...base, p_choice_id: e.choix } } : invalide;
    case "oui_non":
      return typeof e.valeur === "boolean" ? { ok: true, params: { ...base, p_bool: e.valeur } } : invalide;
    case "nombre":
      return typeof e.valeur === "number" && Number.isFinite(e.valeur) && Math.abs(e.valeur) <= 1_000_000_000
        ? { ok: true, params: { ...base, p_number: e.valeur } }
        : invalide;
    default:
      return invalide;
  }
}

/** Message de la base qui demande l'acceptation du règlement (fenêtre « Je participe »). */
export const ACCEPTATION_REQUISE = "Acceptation du règlement requise.";
