"use server";

// Administration des concours PRONOS (P5a, P5b) : chaque action vérifie la garde du module,
// puis le rôle admin du CSE, puis appelle une fonction de P3 qui revérifie tout (admin
// du CSE de l'appelant, concours du CSE, barème figé dès l'ouverture, dates) et journalise.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { messageErreurBase } from "@/lib/invitations";
import { getModuleSession } from "@/lib/modules";
import { estAdminPronos, lireConcoursAdminUn, lireQuestionAdmin } from "@/lib/pronos-admin";
import {
  clotureModifiable,
  parametresCreation,
  parametresMatchPerso,
  parametresModifQuestion,
  parametresQualif,
  parametresQuestion,
  parametresReglages,
  parametresReponse,
  parametresScoreMatch,
  texteReglement,
} from "@/lib/pronos-admin-regles";
import { nomLigue, participantsCoches } from "@/lib/pronos-ligues-regles";
import { createClient } from "@/lib/supabase/server";

export type ResultatAdmin = { ok: true; message: string } | { ok: false; erreur: string } | null;

const REFUS = "Action réservée aux admins du CSE.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function pronos() {
  return (await createClient()).schema("pronos");
}

/** « Nouveau concours » (useActionState) : brouillon, puis la page du concours. */
export async function creerConcours(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  const p = parametresCreation({
    genre: formData.get("genre"),
    titre: formData.get("titre"),
    competition: formData.get("competition"),
    cloture: formData.get("cloture"),
  });
  if (!p.ok) return { ok: false, erreur: p.erreur };
  const { data, error } = await (await pronos()).rpc("create_contest", p.valeur);
  if (error || typeof data !== "string") return { ok: false, erreur: messageErreurBase(error) };
  redirect(`/pronos/admin/${data}`);
}

/** Titre, dates et, en brouillon seulement, barème. */
export async function modifierConcours(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  const id = String(formData.get("concours") ?? "");
  if (!UUID.test(id)) return { ok: false, erreur: "Concours introuvable." };
  // Statut et phases relus en base : le formulaire ne décide pas si le barème est modifiable.
  const concours = await lireConcoursAdminUn(session, id);
  if (!concours) return { ok: false, erreur: "Concours introuvable." };
  const phases = concours.competition?.stages.map((s) => s.code) ?? [];
  const p = parametresReglages(id, concours.status === "brouillon", phases, (nom) => formData.get(nom));
  if (!p.ok) return { ok: false, erreur: p.erreur };
  const { error } = await (await pronos()).rpc("update_contest", p.valeur);
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Réglages enregistrés." };
}

/** Nouvelle version du règlement (les participants l'acceptent de nouveau au prono suivant). */
export async function publierReglement(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  const id = String(formData.get("concours") ?? "");
  if (!UUID.test(id)) return { ok: false, erreur: "Concours introuvable." };
  const texte = texteReglement(formData.get("reglement"));
  if (!texte.ok) return { ok: false, erreur: texte.erreur };
  const { data, error } = await (await pronos()).rpc("publish_rules", { p_contest: id, p_body: texte.valeur });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: `Règlement publié (version ${data}).` };
}

/** Ouvrir (brouillon → ouvert) ou terminer (ouvert → terminé), après confirmation. */
export async function changerStatut(concours: string, statut: "ouvert" | "termine"): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  if (!UUID.test(String(concours)) || (statut !== "ouvert" && statut !== "termine")) return { ok: false, erreur: "Concours introuvable." };
  const { error } = await (await pronos()).rpc("set_contest_status", { p_contest: concours, p_status: statut });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: statut === "ouvert" ? "Concours ouvert." : "Concours terminé." };
}

// -----------------------------------------------------------------------------
// P5b : questions, bonnes réponses, participants
// -----------------------------------------------------------------------------

/** Nouvelle question libre (useActionState). */
export async function ajouterQuestion(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  const p = parametresQuestion(String(formData.get("concours") ?? ""), (nom) => formData.get(nom));
  if (!p.ok) return { ok: false, erreur: p.erreur };
  const { error } = await (await pronos()).rpc("add_question", p.valeur);
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Question ajoutée." };
}

/** Match du CSE (P7) : question de score « Équipe A – Équipe B », clôture au coup d'envoi. */
export async function ajouterMatch(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  const p = parametresMatchPerso(String(formData.get("concours") ?? ""), (nom) => formData.get(nom));
  if (!p.ok) return { ok: false, erreur: p.erreur };
  const { error } = await (await pronos()).rpc("add_question", p.valeur);
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: `Match ajouté : ${p.valeur.p_label}.` };
}

/** « Qui se qualifie ? » sur un match à élimination directe (useActionState). */
export async function ajouterQualif(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  const p = parametresQualif(String(formData.get("concours") ?? ""), (nom) => formData.get(nom));
  if (!p.ok) return { ok: false, erreur: p.erreur };
  const { error } = await (await pronos()).rpc("add_qualifier_question", p.valeur);
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Question « Qui se qualifie ? » ajoutée." };
}

/** Libellé, clôture et points d'une question libre ouverte et non révélée (useActionState). */
export async function modifierQuestion(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  const id = String(formData.get("question") ?? "");
  const q = UUID.test(id) ? await lireQuestionAdmin(session, id) : null;
  if (!q) return { ok: false, erreur: "Question introuvable." };
  const p = parametresModifQuestion(id, clotureModifiable(q), (nom) => formData.get(nom));
  if (!p.ok) return { ok: false, erreur: p.erreur };
  const { error } = await (await pronos()).rpc("update_question", p.valeur);
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Question modifiée." };
}

/** Bonne réponse d'une question libre verrouillée ; une seconde fois = correction (useActionState). */
export async function resoudreQuestion(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  const id = String(formData.get("question") ?? "");
  // Type relu en base : le formulaire ne choisit pas quelle réponse envoyer.
  const q = UUID.test(id) ? await lireQuestionAdmin(session, id) : null;
  if (!q) return { ok: false, erreur: "Question introuvable." };
  const p = parametresReponse(id, q.kind, (nom) => formData.get(nom));
  if (!p.ok) return { ok: false, erreur: p.erreur };
  const { error } = await (await pronos()).rpc("resolve_question", p.valeur);
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Bonne réponse enregistrée : les points sont recalculés dans la minute." };
}

/** Annuler une question (elle ne compte plus) ou la rétablir (brouillon seulement), après confirmation. */
export async function annulerQuestion(question: string, annuler: boolean): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  if (!UUID.test(String(question)) || typeof annuler !== "boolean") return { ok: false, erreur: "Question introuvable." };
  const { error } = await (await pronos()).rpc("cancel_question", { p_question: question, p_cancel: annuler });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: annuler ? "Question annulée." : "Question rétablie." };
}

/** Supprimer une question libre sans aucun pronostic, après confirmation. */
export async function supprimerQuestion(question: string): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  if (!UUID.test(String(question))) return { ok: false, erreur: "Question introuvable." };
  const { error } = await (await pronos()).rpc("delete_question", { p_question: question });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Question supprimée." };
}

/** Ajouter les matchs arrivés au catalogue depuis la création (jamais ceux annulés dans le concours). */
export async function synchroniserMatchs(concours: string): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  if (!UUID.test(String(concours))) return { ok: false, erreur: "Concours introuvable." };
  const { data, error } = await (await pronos()).rpc("sync_contest_matches", { p_contest: concours });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  const n = Number(data ?? 0);
  return { ok: true, message: n === 0 ? "Aucun nouveau match au catalogue." : `${n} match${n > 1 ? "s" : ""} ajouté${n > 1 ? "s" : ""}.` };
}

/** Exclure (hors classement, saisie refusée) ou réintégrer un participant, après confirmation. */
export async function exclureParticipant(participant: string, exclu: boolean): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  if (!UUID.test(String(participant)) || typeof exclu !== "boolean") return { ok: false, erreur: "Participant introuvable." };
  const { error } = await (await pronos()).rpc("set_participant_excluded", { p_participant: participant, p_excluded: exclu });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: exclu ? "Participant exclu." : "Participant réintégré : ses points reviennent au prochain recalcul." };
}

// -----------------------------------------------------------------------------
// P7 : score d'un match du catalogue pour le concours du CSE (migration 16)
// -----------------------------------------------------------------------------

/** Score saisi par l'admin pour son concours (prime sur celui du catalogue). */
export async function enregistrerScoreMatch(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  const p = parametresScoreMatch(String(formData.get("question") ?? ""), (nom) => formData.get(nom));
  if (!p.ok) return { ok: false, erreur: p.erreur };
  const { error } = await (await pronos()).rpc("set_match_score", p.valeur);
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Score enregistré pour votre concours : les points sont recalculés dans la minute." };
}

/** Effacer le score du CSE : le concours reprend celui du catalogue, s'il existe. */
export async function effacerScoreMatch(question: string): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  if (!UUID.test(String(question))) return { ok: false, erreur: "Question introuvable." };
  const { error } = await (await pronos()).rpc("set_match_score", { p_question: question, p_home: null, p_away: null });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Votre score est effacé." };
}

// -----------------------------------------------------------------------------
// P8 : mini-ligues, gérées par l'admin du CSE seul (migration 17)
// -----------------------------------------------------------------------------

/** Nouvelle ligue dans un concours (vide : l'admin ajoute ensuite les membres). */
export async function creerLigue(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  const concours = String(formData.get("concours") ?? "");
  if (!UUID.test(concours)) return { ok: false, erreur: "Concours introuvable." };
  const nom = nomLigue(formData.get("nom"));
  if (!nom.ok) return { ok: false, erreur: nom.erreur };
  const { error } = await (await pronos()).rpc("create_league", { p_contest: concours, p_name: nom.valeur });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: `Ligue « ${nom.valeur} » créée. Ajoutez-y des participants.` };
}

export async function renommerLigue(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  const ligue = String(formData.get("ligue") ?? "");
  if (!UUID.test(ligue)) return { ok: false, erreur: "Ligue introuvable." };
  const nom = nomLigue(formData.get("nom"));
  if (!nom.ok) return { ok: false, erreur: nom.erreur };
  const { error } = await (await pronos()).rpc("rename_league", { p_league: ligue, p_name: nom.valeur });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Nom enregistré." };
}

/** Participants cochés ajoutés à la ligue (déjà membres ignorés). */
export async function ajouterMembresLigue(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  const ligue = String(formData.get("ligue") ?? "");
  if (!UUID.test(ligue)) return { ok: false, erreur: "Ligue introuvable." };
  const ids = participantsCoches(formData.getAll("participant"));
  if (!ids.ok) return { ok: false, erreur: ids.erreur };
  const { data, error } = await (await pronos()).rpc("add_league_members", { p_league: ligue, p_participants: ids.valeur });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  const n = typeof data === "number" ? data : 0;
  return { ok: true, message: n === 0 ? "Déjà membres : rien à ajouter." : `${n} membre${n > 1 ? "s" : ""} ajouté${n > 1 ? "s" : ""}.` };
}

export async function retirerMembreLigue(ligue: string, participant: string): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  if (!UUID.test(String(ligue)) || !UUID.test(String(participant))) return { ok: false, erreur: "Membre introuvable." };
  const { error } = await (await pronos()).rpc("remove_league_member", { p_league: ligue, p_participant: participant });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Membre retiré." };
}

/** Remise à zéro des points de la ligue (le classement du concours ne change pas). */
export async function remettreLigueAZero(ligue: string): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  if (!UUID.test(String(ligue))) return { ok: false, erreur: "Ligue introuvable." };
  const { error } = await (await pronos()).rpc("reset_league", { p_league: ligue });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Points de la ligue remis à zéro." };
}

export async function supprimerLigue(ligue: string): Promise<ResultatAdmin> {
  const session = await getModuleSession("pronos");
  if (!session) return { ok: false, erreur: REFUS };
  if (!estAdminPronos(session)) return { ok: false, erreur: REFUS };
  if (!UUID.test(String(ligue))) return { ok: false, erreur: "Ligue introuvable." };
  const { error } = await (await pronos()).rpc("delete_league", { p_league: ligue });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Ligue supprimée." };
}
