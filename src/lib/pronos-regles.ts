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
  stage: { name: string; knockout?: boolean } | null;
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
  match_id?: string | null;
  about_match_id?: string | null;
  match: MatchLu | null;
  /** Match d'une question « Qui se qualifie ? ». */
  about: { kickoff_at: string; status: MatchLu["status"] } | null;
  choix: { id: string; label: string; position: number }[];
  /** Réponse officielle, posée à la résolution (P4b : affichée avec les pronos des autres). */
  answer_home?: number | null;
  answer_away?: number | null;
  answer_choice_id?: string | null;
  answer_number?: number | null;
  answer_bool?: boolean | null;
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

/**
 * Match personnalisé d'un CSE (P7) : question de score libre dont l'intitulé est
 * « Équipe A – Équipe B » (posé par le formulaire « Ajouter un match »). Rend les deux
 * équipes, ou null pour toute autre question.
 */
export function equipesMatchPerso(q: { kind: string; match?: unknown; label: string | null }): [string, string] | null {
  if (q.kind !== "score" || q.match || !q.label) return null;
  const parties = q.label.split(" – ");
  if (parties.length !== 2) return null;
  const [a, b] = parties.map((x) => x.trim());
  return a && b ? [a, b] : null;
}

/**
 * Score officiel d'un match pour ce concours (P7) : celui saisi par l'admin du CSE
 * s'il existe (question résolue), sinon celui de l'Éditeur une fois le match terminé.
 */
export function scoreOfficiel(q: QuestionLue): { domicile: number; exterieur: number; source: "cse" | "editeur" } | null {
  if (!q.match) return null;
  if (q.status === "resolue" && q.answer_home != null && q.answer_away != null) {
    return { domicile: q.answer_home, exterieur: q.answer_away, source: "cse" };
  }
  if (q.match.status === "termine" && q.match.home_score !== null && q.match.away_score !== null) {
    return { domicile: q.match.home_score, exterieur: q.match.away_score, source: "editeur" };
  }
  return null;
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

// -----------------------------------------------------------------------------
// P4b : classement, pronos des autres une fois révélés, historique des points
// -----------------------------------------------------------------------------

/**
 * Pronostics des autres visibles, comme pronos_private.question_revealed (P1) :
 * révélation figée, question résolue, clôture passée (question sans match), ou
 * coup d'envoi passé d'un match en cours ou terminé. Jamais pour un match reporté.
 * La RLS de pronos.predictions applique la même règle : ceci ne sert qu'à l'écran.
 */
export function revelee(q: QuestionLue, maintenant: Date): boolean {
  if (q.revealed_at !== null || q.status === "resolue") return true;
  const t = maintenant.getTime();
  if (!q.match) return q.locks_at !== null && t >= new Date(q.locks_at).getTime();
  return (q.match.status === "en_cours" || q.match.status === "termine") && t >= new Date(q.match.kickoff_at).getTime();
}

/** Pronostic d'un participant (contenu lisible une fois la question révélée). */
export type PronoParticipant = PronoLu & { participant_id: string };

/** Répartition des réponses d'une question : la plus fréquente d'abord, puis par ordre alphabétique. */
export function repartition(q: QuestionLue, pronos: readonly PronoLu[]): { reponse: string; nombre: number }[] {
  const compte = new Map<string, number>();
  for (const p of pronos) {
    const r = resumeProno(q, p);
    compte.set(r, (compte.get(r) ?? 0) + 1);
  }
  return [...compte]
    .map(([reponse, nombre]) => ({ reponse, nombre }))
    .sort((a, b) => b.nombre - a.nombre || a.reponse.localeCompare(b.reponse, "fr"));
}

export type LigneHistorique = { question: QuestionLue; prono: PronoLu; cumul: number };

/**
 * Historique d'un participant : ses pronostics sur les questions révélées, dans l'ordre
 * des coups d'envoi, avec le total cumulé (un prono pas encore compté n'ajoute rien).
 */
export function historique(questions: readonly QuestionLue[], pronos: readonly PronoLu[], maintenant: Date): LigneHistorique[] {
  const parQuestion = new Map(pronos.map((p) => [p.question_id, p]));
  let cumul = 0;
  const lignes: LigneHistorique[] = [];
  for (const q of trierQuestions(questions)) {
    const prono = parQuestion.get(q.id);
    if (!prono || q.status === "annulee" || !revelee(q, maintenant)) continue;
    cumul += prono.points ?? 0;
    lignes.push({ question: q, prono, cumul });
  }
  return lignes;
}

/** Nom affiché d'un participant (nom du membre dans le CSE), avec repli neutre. */
export function nomParticipant(noms: ReadonlyMap<string, string>, userId: string | null): string {
  return (userId && noms.get(userId)) || "Participant";
}

/** « 1er », « 2e », « 3e »… */
export function rangCourt(rang: number): string {
  return rang === 1 ? "1er" : `${rang}e`;
}

/** Réponse officielle d'une question résolue, résumée comme un prono (« 2 – 1 », « Oui »…), ou null. */
export function bonneReponse(q: QuestionLue): string | null {
  if (q.status !== "resolue") return null;
  const r = resumeProno(q, {
    question_id: q.id,
    home_score: q.answer_home ?? null,
    away_score: q.answer_away ?? null,
    choice_id: q.answer_choice_id ?? null,
    number_value: q.answer_number ?? null,
    bool_value: q.answer_bool ?? null,
    points: null,
    is_default: false,
  });
  return r === "—" ? null : r;
}
