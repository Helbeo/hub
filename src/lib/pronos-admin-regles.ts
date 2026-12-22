// Règles des écrans admin de PRONOS (P5a), sans dépendance à Next ni à Supabase :
// testées seules (tests/unit/pronos-admin.test.ts). La base revérifie tout (fonctions
// de P3 : admin du CSE, barème figé dès l'ouverture, dates, bornes) ; ces contrôles ne
// servent qu'à refuser tôt une saisie mal formée avec un message clair.

import { FUSEAU } from "./commun-regles.ts";
import { UUID } from "./commun-regles.ts";
import { equipesMatchPerso } from "./pronos-regles.ts";

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export type Statut = "brouillon" | "ouvert" | "termine";
export const LIBELLE_STATUT: Record<Statut, string> = { brouillon: "Brouillon", ouvert: "Ouvert", termine: "Terminé" };

/** Décalage de Paris (minutes, ex. 60 ou 120) à un instant donné. */
function decalageParis(instant: number): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: FUSEAU, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(new Date(instant)).map((x) => [x.type, x.value]),
  );
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(instant / 60000) * 60000) / 60000;
}

/** « 2027-06-11T21:00 » (champ datetime-local, heure de Paris) → instant ISO, ou null. */
export function parisVersIso(local: string): string | null {
  const m = LOCAL.exec(local);
  if (!m) return null;
  const [, a, mo, j, h, mi] = m.map(Number);
  const naif = Date.UTC(a, mo - 1, j, h, mi);
  const verif = new Date(naif);
  if (verif.getUTCMonth() !== mo - 1 || verif.getUTCDate() !== j || h > 23 || mi > 59) return null;
  let instant = naif - decalageParis(naif) * 60000;
  instant = naif - decalageParis(instant) * 60000;
  return new Date(instant).toISOString();
}

/** Instant ISO → « 2027-06-11T21:00 » (heure de Paris), pour pré-remplir un champ datetime-local. */
export function isoVersParis(iso: string): string {
  const t = new Date(iso).getTime();
  return new Date(t + decalageParis(t) * 60000).toISOString().slice(0, 16);
}

type Ok<T> = { ok: true; valeur: T };
type Ko = { ok: false; erreur: string };
const ko = (erreur: string): Ko => ({ ok: false, erreur });

const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function titre(v: unknown): Ok<string> | Ko {
  const t = texte(v);
  return t.length >= 1 && t.length <= 120 ? { ok: true, valeur: t } : ko("Titre : 1 à 120 caractères.");
}

function date(v: unknown, nom: string, requise: boolean): Ok<string | null> | Ko {
  const t = texte(v);
  if (t === "") return requise ? ko(`${nom} : date requise.`) : { ok: true, valeur: null };
  const iso = parisVersIso(t);
  return iso ? { ok: true, valeur: iso } : ko(`${nom} : date invalide.`);
}

function entier(v: unknown, nom: string, min: number, max: number): Ok<number> | Ko {
  const t = texte(v);
  const n = Number(t);
  return t !== "" && Number.isInteger(n) && n >= min && n <= max ? { ok: true, valeur: n } : ko(`${nom} : nombre entier de ${min} à ${max}.`);
}

export type ParamsCreation = {
  p_kind: "evenement" | "quotidien";
  p_title: string;
  p_competition_id: string | null;
  p_closes_at: string | null;
  p_resolves_at: null;
};

/** Paramètres de pronos.create_contest d'après le formulaire « Nouveau concours ». */
export function parametresCreation(f: { genre: unknown; titre: unknown; competition: unknown; cloture: unknown }): Ok<ParamsCreation> | Ko {
  const genre = f.genre === "quotidien" ? "quotidien" : f.genre === "evenement" ? "evenement" : null;
  if (!genre) return ko("Choisissez le type de concours.");
  const t = titre(f.titre);
  if (!t.ok) return t;
  const competition = texte(f.competition);
  if (genre === "evenement" && !UUID.test(competition)) return ko("Choisissez une compétition.");
  // Sur une compétition, la clôture par défaut est la fin de la compétition (create_contest).
  const cloture = date(f.cloture, "Clôture", genre === "quotidien");
  if (!cloture.ok) return cloture;
  return {
    ok: true,
    valeur: {
      p_kind: genre,
      p_title: t.valeur,
      p_competition_id: genre === "evenement" ? competition : null,
      p_closes_at: cloture.valeur,
      p_resolves_at: null,
    },
  };
}

export type ParamsReglages = {
  p_contest: string;
  p_title: string;
  p_closes_at: string;
  p_resolves_at: string;
  p_points_exact: number | null;
  p_points_outcome: number | null;
  p_points_goal_diff: number | null;
  p_stage_multipliers: Record<string, number> | null;
  p_default_score_enabled: boolean | null;
};

/**
 * Paramètres de pronos.update_contest. Barème (points, coefficients, 1-1) envoyé en
 * brouillon seulement (décision de Lucas, P3) ; sinon null = inchangé. Coefficients :
 * entiers de 1 à 10 sur les phases de la compétition, 1 = pas de coefficient (non envoyé).
 */
export function parametresReglages(
  concours: string,
  brouillon: boolean,
  phases: readonly string[],
  f: (nom: string) => unknown,
): Ok<ParamsReglages> | Ko {
  if (!UUID.test(concours)) return ko("Concours introuvable.");
  const t = titre(f("titre"));
  if (!t.ok) return t;
  const cloture = date(f("cloture"), "Clôture", true);
  if (!cloture.ok) return cloture;
  const resolution = date(f("resolution"), "Résultats", true);
  if (!resolution.ok) return resolution;
  if (resolution.valeur! < cloture.valeur!) return ko("Les résultats doivent suivre la clôture.");
  const base = {
    p_contest: concours,
    p_title: t.valeur,
    p_closes_at: cloture.valeur!,
    p_resolves_at: resolution.valeur!,
    p_points_exact: null,
    p_points_outcome: null,
    p_points_goal_diff: null,
    p_stage_multipliers: null,
    p_default_score_enabled: null,
  };
  if (!brouillon) return { ok: true, valeur: base };
  const exact = entier(f("points_exact"), "Score exact", 0, 100);
  if (!exact.ok) return exact;
  const resultat = entier(f("points_outcome"), "Bon résultat", 0, 100);
  if (!resultat.ok) return resultat;
  const ecart = entier(f("points_goal_diff"), "Bon écart", 0, 100);
  if (!ecart.ok) return ecart;
  const coefficients: Record<string, number> = {};
  for (const code of phases) {
    const c = entier(f(`coef_${code}`), "Coefficient", 1, 10);
    if (!c.ok) return c;
    if (c.valeur !== 1) coefficients[code] = c.valeur;
  }
  return {
    ok: true,
    valeur: {
      ...base,
      p_points_exact: exact.valeur,
      p_points_outcome: resultat.valeur,
      p_points_goal_diff: ecart.valeur,
      p_stage_multipliers: coefficients,
      p_default_score_enabled: f("defaut_1_1") === "on",
    },
  };
}

/** Texte d'un règlement (publish_rules) : 1 à 50 000 caractères. */
export function texteReglement(v: unknown): Ok<string> | Ko {
  const t = texte(v);
  return t.length >= 1 && t.length <= 50_000 ? { ok: true, valeur: t } : ko("Règlement vide ou trop long (50 000 caractères au plus).");
}

/**
 * Modèle de règlement proposé à la première publication. À faire valider juridiquement
 * (concours gratuit, lots, données personnelles) : l'admin du CSE l'adapte.
 */
export function modeleReglement(titreConcours: string, nomCse: string, genre: "evenement" | "quotidien" = "evenement"): string {
  const sport = genre === "evenement";
  return [
    `Règlement du concours « ${titreConcours} » organisé par ${nomCse}.`,
    "",
    "1. Participation gratuite, libre et facultative, sans mise ni contrepartie financière, réservée aux membres du CSE. Elle n'a aucun lien avec l'évaluation ni la rémunération.",
    sport
      ? "2. Chaque pronostic est modifiable jusqu'au coup d'envoi du match (ou jusqu'à la clôture de la question), puis verrouillé."
      : "2. Chaque réponse est modifiable jusqu'à la clôture de la question (ou au coup d'envoi d'un match), puis verrouillée.",
    sport
      ? "3. Points : voir le barème affiché sur la page du concours. Un match sans résultat officiel ne compte pas."
      : "3. Points : indiqués pour chaque question (barème du concours pour un match). Une question annulée ne compte pour personne.",
    sport
      ? "4. Égalités départagées par le nombre de scores exacts, puis de bons résultats, puis la date d'inscription."
      : "4. Égalités départagées par le nombre de scores exacts sur les matchs, puis de bons résultats, puis la date d'inscription (la plus ancienne d'abord).",
    sport
      ? "5. Les pronostics de chacun deviennent visibles des autres participants au coup d'envoi, avec leur nom."
      : "5. Les réponses de chacun deviennent visibles des autres participants à la clôture de la question, avec leur nom.",
    "6. Lots éventuels : précisés par le CSE.",
    "7. Le CSE peut suspendre la participation d'un membre en cas d'abus.",
  ].join("\n");
}

// -----------------------------------------------------------------------------
// P5b : questions, bonnes réponses, exclusion
// -----------------------------------------------------------------------------

export type TypeLibre = "choix" | "oui_non" | "nombre" | "score";
export const LIBELLE_TYPE: Record<TypeLibre, string> = {
  choix: "Choix parmi des réponses",
  oui_non: "Oui / non",
  nombre: "Nombre",
  score: "Score (hors catalogue)",
};

function points(v: unknown): Ok<number> | Ko {
  return entier(v, "Points", 0, 100);
}

function libelle(v: unknown): Ok<string> | Ko {
  const t = texte(v);
  return t.length >= 1 && t.length <= 200 ? { ok: true, valeur: t } : ko("Question : 1 à 200 caractères.");
}

/** Réponses proposées d'une question à choix : une par ligne, 2 à 50 distinctes, 120 caractères au plus. */
export function reponsesProposees(v: unknown): Ok<string[]> | Ko {
  const lignes = texte(v).split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== "");
  if (new Set(lignes.map((l) => l.toLocaleLowerCase("fr"))).size !== lignes.length) return ko("Réponses : chacune une seule fois.");
  if (lignes.length < 2 || lignes.length > 50) return ko("Réponses : de 2 à 50, une par ligne.");
  if (lignes.some((l) => l.length > 120)) return ko("Réponses : 120 caractères au plus chacune.");
  return { ok: true, valeur: lignes };
}

export type ParamsQuestion = {
  p_contest: string;
  p_kind: TypeLibre;
  p_label: string;
  p_locks_at: string | null;
  p_points: number;
  p_choices: string[] | null;
};

/** Paramètres de pronos.add_question (clôture vide = clôture du concours). */
export function parametresQuestion(concours: string, f: (nom: string) => unknown): Ok<ParamsQuestion> | Ko {
  if (!UUID.test(concours)) return ko("Concours introuvable.");
  const genre = f("genre");
  if (genre !== "choix" && genre !== "oui_non" && genre !== "nombre" && genre !== "score") return ko("Choisissez le type de question.");
  const l = libelle(f("libelle"));
  if (!l.ok) return l;
  const cloture = date(f("cloture"), "Clôture", false);
  if (!cloture.ok) return cloture;
  const p = points(f("points"));
  if (!p.ok) return p;
  let choix: string[] | null = null;
  if (genre === "choix") {
    const r = reponsesProposees(f("reponses"));
    if (!r.ok) return r;
    choix = r.valeur;
  }
  return { ok: true, valeur: { p_contest: concours, p_kind: genre, p_label: l.valeur, p_locks_at: cloture.valeur, p_points: p.valeur, p_choices: choix } };
}

/** Paramètres de pronos.update_question ; la clôture d'un « Qui se qualifie ? » suit le match (jamais envoyée). */
export function parametresModifQuestion(
  question: string,
  dateModifiable: boolean,
  f: (nom: string) => unknown,
): Ok<{ p_question: string; p_label: string; p_locks_at: string | null; p_points: number }> | Ko {
  if (!UUID.test(question)) return ko("Question introuvable.");
  const l = libelle(f("libelle"));
  if (!l.ok) return l;
  const cloture = dateModifiable ? date(f("cloture"), "Clôture", true) : ({ ok: true, valeur: null } as const);
  if (!cloture.ok) return cloture;
  const p = points(f("points"));
  if (!p.ok) return p;
  return { ok: true, valeur: { p_question: question, p_label: l.valeur, p_locks_at: cloture.valeur, p_points: p.valeur } };
}

export type ParamsReponse = {
  p_question: string;
  p_home: number | null;
  p_away: number | null;
  p_choice_id: string | null;
  p_number: number | null;
  p_bool: boolean | null;
};

/** Paramètres de pronos.resolve_question selon le type de la question (relu en base par l'action). */
export function parametresReponse(question: string, genre: TypeLibre, f: (nom: string) => unknown): Ok<ParamsReponse> | Ko {
  if (!UUID.test(question)) return ko("Question introuvable.");
  const base = { p_question: question, p_home: null, p_away: null, p_choice_id: null, p_number: null, p_bool: null };
  switch (genre) {
    case "score": {
      const d = entier(f("domicile"), "Score", 0, 200);
      if (!d.ok) return d;
      const e = entier(f("exterieur"), "Score", 0, 200);
      if (!e.ok) return e;
      return { ok: true, valeur: { ...base, p_home: d.valeur, p_away: e.valeur } };
    }
    case "choix": {
      const c = texte(f("choix"));
      return UUID.test(c) ? { ok: true, valeur: { ...base, p_choice_id: c } } : ko("Choisissez la bonne réponse.");
    }
    case "oui_non": {
      const v = f("valeur");
      return v === "oui" || v === "non" ? { ok: true, valeur: { ...base, p_bool: v === "oui" } } : ko("Choisissez la bonne réponse.");
    }
    case "nombre": {
      const t = texte(f("nombre")).replace(",", ".");
      const n = Number(t);
      return t !== "" && Number.isFinite(n) && Math.abs(n) <= 1_000_000_000 ? { ok: true, valeur: { ...base, p_number: n } } : ko("Nombre invalide.");
    }
  }
}

/** Paramètres de pronos.add_qualifier_question. */
export function parametresQualif(concours: string, f: (nom: string) => unknown): Ok<{ p_contest: string; p_match_id: string; p_points: number }> | Ko {
  if (!UUID.test(concours)) return ko("Concours introuvable.");
  const m = texte(f("match"));
  if (!UUID.test(m)) return ko("Choisissez un match.");
  const p = points(f("points"));
  if (!p.ok) return p;
  return { ok: true, valeur: { p_contest: concours, p_match_id: m, p_points: p.valeur } };
}

export type QuestionPourAdmin = {
  match_id: string | null;
  about_match_id: string | null;
  status: "ouverte" | "resolue" | "annulee";
  locks_at: string | null;
};

export type ActionsQuestion = { modifier: boolean; resoudre: boolean; annuler: boolean; retablir: boolean; supprimer: boolean };

/**
 * Ce que l'admin peut faire d'une question (mêmes règles que les fonctions de P3 ; la base
 * a le dernier mot). Question de match : seulement l'annuler (ou la rétablir en brouillon).
 */
export function actionsQuestion(q: QuestionPourAdmin, o: { revelee: boolean; pronos: number; statutConcours: Statut; maintenant: Date }): ActionsQuestion {
  const aucune = { modifier: false, resoudre: false, annuler: false, retablir: false, supprimer: false };
  if (o.statutConcours === "termine") return aucune;
  if (q.status === "annulee") return { ...aucune, retablir: o.statutConcours === "brouillon" };
  const libre = q.match_id === null;
  const verrouillee = q.locks_at !== null && o.maintenant.getTime() >= new Date(q.locks_at).getTime();
  return {
    modifier: libre && q.status === "ouverte" && !o.revelee,
    resoudre: libre && verrouillee,
    annuler: true,
    retablir: false,
    supprimer: libre && o.pronos === 0,
  };
}

/** Une clôture modifiable ? Non pour « Qui se qualifie ? » (elle suit le coup d'envoi du match). */
export function clotureModifiable(q: { about_match_id: string | null }): boolean {
  return q.about_match_id === null;
}

// -----------------------------------------------------------------------------
// P7 : matchs personnalisés du CSE (question de score libre « Équipe A – Équipe B »)
// -----------------------------------------------------------------------------

function equipe(v: unknown, nom: string): Ok<string> | Ko {
  const t = texte(v).replace(/\s+/g, " ");
  if (t.length < 1 || t.length > 60) return ko(`${nom} : 1 à 60 caractères.`);
  if (t.includes("–")) return ko(`${nom} : sans tiret long (–).`);
  return { ok: true, valeur: t };
}

/**
 * Paramètres de pronos.add_question pour un match du CSE : question de score, intitulé
 * « Équipe A – Équipe B », clôture au coup d'envoi (obligatoire, heure de Paris).
 * Points comptés avec le barème du concours, comme un match du catalogue.
 */
export function parametresMatchPerso(concours: string, f: (nom: string) => unknown): Ok<ParamsQuestion> | Ko {
  if (!UUID.test(concours)) return ko("Concours introuvable.");
  const a = equipe(f("domicile"), "Équipe à domicile");
  if (!a.ok) return a;
  const b = equipe(f("exterieur"), "Équipe à l'extérieur");
  if (!b.ok) return b;
  if (a.valeur.toLocaleLowerCase("fr") === b.valeur.toLocaleLowerCase("fr")) return ko("Choisissez deux équipes différentes.");
  const envoi = date(f("coup_envoi"), "Coup d'envoi", true);
  if (!envoi.ok) return envoi;
  return {
    ok: true,
    valeur: { p_contest: concours, p_kind: "score", p_label: `${a.valeur} – ${b.valeur}`, p_locks_at: envoi.valeur, p_points: 3, p_choices: null },
  };
}

// -----------------------------------------------------------------------------
// P7 : score d'un match du catalogue saisi par le CSE pour son concours (migration 16)
// -----------------------------------------------------------------------------

/** Vrai si l'admin peut saisir (ou effacer) le score du CSE : match du catalogue commencé, question active, concours pas terminé. */
export function scoreMatchModifiable(
  q: { match_id: string | null; status: QuestionPourAdmin["status"]; coup_envoi: string | null },
  statutConcours: Statut,
  maintenant: Date,
): boolean {
  return (
    q.match_id !== null &&
    q.status !== "annulee" &&
    statutConcours !== "termine" &&
    q.coup_envoi !== null &&
    maintenant.getTime() >= new Date(q.coup_envoi).getTime()
  );
}

/** Paramètres de pronos.set_match_score (les deux scores, de 0 à 200). */
export function parametresScoreMatch(question: string, f: (nom: string) => unknown): Ok<{ p_question: string; p_home: number; p_away: number }> | Ko {
  if (!UUID.test(question)) return ko("Question introuvable.");
  const d = entier(f("domicile"), "Score", 0, 200);
  if (!d.ok) return d;
  const e = entier(f("exterieur"), "Score", 0, 200);
  if (!e.ok) return e;
  return { ok: true, valeur: { p_question: question, p_home: d.valeur, p_away: e.valeur } };
}

// -----------------------------------------------------------------------------
// Page « Scores » (/pronos/admin/scores) : les matchs commencés d'un concours du CSE
// -----------------------------------------------------------------------------

export type QuestionAvecScore = QuestionPourAdmin & {
  kind: string;
  label: string | null;
  match: { kickoff_at: string; status: string } | null;
};

/**
 * Score à gérer par l'admin pour cette question, ou null :
 * - « catalogue » : match du catalogue commencé (pronos.set_match_score, pour son concours seul) ;
 * - « perso » : match ajouté par le CSE, commencé (pronos.resolve_question).
 * Concours ouvert seulement. Un match annulé au catalogue n'attend pas de score.
 */
export function scoreAGerer(q: QuestionAvecScore, statutConcours: Statut, maintenant: Date): "catalogue" | "perso" | null {
  if (statutConcours !== "ouvert") return null;
  if (q.match_id !== null) {
    const ok = scoreMatchModifiable({ match_id: q.match_id, status: q.status, coup_envoi: q.match?.kickoff_at ?? null }, statutConcours, maintenant);
    return ok && (q.match?.status !== "annule" || q.status === "resolue") ? "catalogue" : null;
  }
  if (q.status === "annulee" || !equipesMatchPerso(q)) return null;
  return q.locks_at !== null && maintenant.getTime() >= new Date(q.locks_at).getTime() ? "perso" : null;
}
