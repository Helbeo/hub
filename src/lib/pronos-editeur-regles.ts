// Règles du calendrier commun des matchs (P6, sans les scores depuis le 22/12/2026) : formulaires et actions permises sur un
// match du catalogue. Pures (testées dans tests/unit/pronos-editeur.test.ts) ; la base
// a le dernier mot (fonctions de la migration 15, réservées aux super-admins).
import { parisVersIso } from "./pronos-admin-regles.ts";
import { UUID } from "./commun-regles.ts";

export type StatutMatch = "prevu" | "en_cours" | "termine" | "reporte" | "annule";

export const LIBELLE_STATUT_MATCH: Record<StatutMatch, string> = {
  prevu: "Prévu",
  en_cours: "En cours",
  termine: "Terminé",
  reporte: "Reporté",
  annule: "Annulé",
};

type Ok<T> = { ok: true; valeur: T };
type Ko = { ok: false; erreur: string };
const ko = (erreur: string): Ko => ({ ok: false, erreur });
const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/**
 * Statuts que la console peut poser sur le calendrier commun. « En cours » et « Terminé » n'en
 * font pas partie : le score se saisit chez chaque client (décision de Lucas, 22/12/2026).
 */
export const STATUTS_CALENDRIER = ["prevu", "reporte", "annule"] as const satisfies readonly StatutMatch[];
export type StatutCalendrier = (typeof STATUTS_CALENDRIER)[number];

export type ParamsStatut = { p_match: string; p_status: StatutCalendrier; p_home: null; p_away: null };

/** Paramètres de pronos.set_match_result, sans score : prévu, reporté ou annulé. */
export function parametresStatut(match: string, f: (nom: string) => unknown): Ok<ParamsStatut> | Ko {
  if (!UUID.test(match)) return ko("Match introuvable.");
  const statut = STATUTS_CALENDRIER.find((s) => s === texte(f("statut")));
  if (!statut) return ko("Choisissez un statut.");
  return { ok: true, valeur: { p_match: match, p_status: statut, p_home: null, p_away: null } };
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
 * - statutModifiable : match prévu, reporté ou annulé. Un match en cours ou terminé au catalogue
 *   garde son résultat, que des concours utilisent peut-être ;
 * - dateModifiable / afficheModifiable : coup d'envoi à venir, match prévu ou reporté ;
 * - afficheComplete : les deux équipes connues.
 */
export function etatMatchEditeur(m: MatchPourEditeur, maintenant: Date) {
  const passe = new Date(m.kickoff_at).getTime() <= maintenant.getTime();
  const avenir = !passe && (m.status === "prevu" || m.status === "reporte");
  return {
    statutModifiable: (STATUTS_CALENDRIER as readonly StatutMatch[]).includes(m.status),
    dateModifiable: avenir,
    afficheModifiable: avenir,
    afficheComplete: m.home_team_id !== null && m.away_team_id !== null,
  };
}
