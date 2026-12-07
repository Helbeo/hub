// Règles des écrans admin de PRONOS (P5a), sans dépendance à Next ni à Supabase :
// testées seules (tests/unit/pronos-admin.test.ts). La base revérifie tout (fonctions
// de P3 : admin du CSE, barème figé dès l'ouverture, dates, bornes) ; ces contrôles ne
// servent qu'à refuser tôt une saisie mal formée avec un message clair.

export const FUSEAU = "Europe/Paris";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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
export function modeleReglement(titreConcours: string, nomCse: string): string {
  return [
    `Règlement du concours « ${titreConcours} » organisé par ${nomCse}.`,
    "",
    "1. Participation gratuite, sans mise ni contrepartie financière, réservée aux membres du CSE.",
    "2. Chaque pronostic est modifiable jusqu'au coup d'envoi du match (ou jusqu'à la clôture de la question), puis verrouillé.",
    "3. Points : voir le barème affiché sur la page du concours. Un match sans résultat officiel ne compte pas.",
    "4. Égalités départagées par le nombre de scores exacts, puis de bons résultats, puis la date d'inscription.",
    "5. Les pronostics de chacun deviennent visibles des autres participants au coup d'envoi.",
    "6. Lots éventuels : précisés par le CSE.",
    "7. Le CSE peut suspendre la participation d'un membre en cas d'abus.",
  ].join("\n");
}
