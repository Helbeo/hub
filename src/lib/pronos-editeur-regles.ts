// Règles de l'écran Éditeur des scores (P6) : formulaires et actions permises sur un
// match du catalogue. Pures (testées dans tests/unit/pronos-editeur.test.ts) ; la base
// a le dernier mot (fonctions de la migration 15, réservées aux super-admins).
import { parisVersIso } from "./pronos-admin-regles.ts";

export type StatutMatch = "prevu" | "en_cours" | "termine" | "reporte" | "annule";

export const LIBELLE_STATUT_MATCH: Record<StatutMatch, string> = {
  prevu: "Prévu",
  en_cours: "En cours",
  termine: "Terminé",
  reporte: "Reporté",
  annule: "Annulé",
};

const STATUTS = Object.keys(LIBELLE_STATUT_MATCH) as StatutMatch[];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Ok<T> = { ok: true; valeur: T };
type Ko = { ok: false; erreur: string };
const ko = (erreur: string): Ko => ({ ok: false, erreur });
const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function but(v: unknown): Ok<number | null> | Ko {
  const t = texte(v);
  if (t === "") return { ok: true, valeur: null };
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 && n <= 200 ? { ok: true, valeur: n } : ko("Score : nombre entier de 0 à 200.");
}

export type ParamsResultat = { p_match: string; p_status: StatutMatch; p_home: number | null; p_away: number | null };

/**
 * Paramètres de pronos.set_match_result. Score des deux côtés ou d'aucun ; obligatoire
 * pour « Terminé », interdit pour « Prévu », « Reporté » et « Annulé » (provisoire
 * possible « En cours »).
 */
export function parametresResultat(match: string, f: (nom: string) => unknown): Ok<ParamsResultat> | Ko {
  if (!UUID.test(match)) return ko("Match introuvable.");
  const statut = texte(f("statut")) as StatutMatch;
  if (!STATUTS.includes(statut)) return ko("Choisissez un statut.");
  const d = but(f("domicile"));
  if (!d.ok) return d;
  const e = but(f("exterieur"));
  if (!e.ok) return e;
  if ((d.valeur === null) !== (e.valeur === null)) return ko("Score : renseignez les deux équipes.");
  if (statut === "termine" && d.valeur === null) return ko("Un match terminé a besoin de son score.");
  if ((statut === "prevu" || statut === "reporte" || statut === "annule") && d.valeur !== null) {
    return ko("Pas de score pour un match prévu, reporté ou annulé : videz les cases.");
  }
  return { ok: true, valeur: { p_match: match, p_status: statut, p_home: d.valeur, p_away: e.valeur } };
}

/** Paramètres de pronos.set_match_kickoff : nouvelle date, heure de Paris, dans le futur. */
export function parametresCoupEnvoi(match: string, f: (nom: string) => unknown, maintenant: Date): Ok<{ p_match: string; p_kickoff: string }> | Ko {
  if (!UUID.test(match)) return ko("Match introuvable.");
  const iso = parisVersIso(texte(f("coup_envoi")));
  if (!iso) return ko("Coup d'envoi : date invalide.");
  if (new Date(iso).getTime() <= maintenant.getTime()) return ko("Le nouveau coup d'envoi doit être dans le futur.");
  return { ok: true, valeur: { p_match: match, p_kickoff: iso } };
}

/** Paramètres de pronos.set_match_teams : chaque côté une équipe ou « à déterminer » (vide), jamais deux fois la même. */
export function parametresAffiche(match: string, f: (nom: string) => unknown): Ok<{ p_match: string; p_home: string | null; p_away: string | null }> | Ko {
  if (!UUID.test(match)) return ko("Match introuvable.");
  const equipe = (v: unknown): Ok<string | null> | Ko => {
    const t = texte(v);
    return t === "" ? { ok: true, valeur: null } : UUID.test(t) ? { ok: true, valeur: t } : ko("Équipe introuvable.");
  };
  const d = equipe(f("domicile"));
  if (!d.ok) return d;
  const e = equipe(f("exterieur"));
  if (!e.ok) return e;
  if (d.valeur !== null && d.valeur === e.valeur) return ko("Choisissez deux équipes différentes.");
  return { ok: true, valeur: { p_match: match, p_home: d.valeur, p_away: e.valeur } };
}

export type MatchPourEditeur = {
  kickoff_at: string;
  status: StatutMatch;
  home_team_id: string | null;
  away_team_id: string | null;
};

/**
 * Ce que l'écran propose pour un match (la base revérifie) :
 * - aSaisir : coup d'envoi passé, ni terminé, ni reporté, ni annulé (résultat attendu) ;
 * - dateModifiable / afficheModifiable : coup d'envoi à venir, match prévu ou reporté ;
 * - afficheComplete : les deux équipes connues (sinon pas de résultat possible).
 */
export function etatMatchEditeur(m: MatchPourEditeur, maintenant: Date) {
  const passe = new Date(m.kickoff_at).getTime() <= maintenant.getTime();
  const avenir = !passe && (m.status === "prevu" || m.status === "reporte");
  return {
    aSaisir: passe && (m.status === "prevu" || m.status === "en_cours"),
    dateModifiable: avenir,
    afficheModifiable: avenir,
    afficheComplete: m.home_team_id !== null && m.away_team_id !== null,
  };
}
