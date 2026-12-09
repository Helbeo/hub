"use server";

// Boîte à idées (migration 27) : actions de l'écran. Chaque action vérifie d'abord la
// session (membre du CSE de l'adresse, module actif), puis appelle la fonction de la base
// avec la session du compte (rôle authenticated) : la base refait tous les contrôles
// (CSE, module, auteur, admin, longueurs, 5 idées sur 24 h) et renvoie la fiche à jour.
import { estStatut, estUuid, lireIdee, REPONSE_MAX, verifierIdee, type Idee } from "@/lib/idees-regles";
import { messageErreurBase } from "@/lib/invitations";
import { getModuleSession } from "@/lib/modules";
import { createClient } from "@/lib/supabase/server";

export type ResultatIdee = { ok: true; idee: Idee } | { ok: false; erreur: string };
export type ResultatRetrait = { ok: true } | { ok: false; erreur: string };

const INDISPONIBLE = "La Boîte à idées n'est pas disponible.";
const INTROUVABLE = "Idée introuvable.";

/** Fiche renvoyée par la base, ou l'erreur à afficher. */
function resultat(data: unknown, error: { code?: string; message?: string } | null): ResultatIdee {
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  const idee = lireIdee(data);
  return idee ? { ok: true, idee } : { ok: false, erreur: messageErreurBase(null) };
}

/** Proposer une idée (titre, description facultative). */
export async function proposerIdee(titre: string, description: string): Promise<ResultatIdee> {
  const session = await getModuleSession("idees");
  if (!session) return { ok: false, erreur: INDISPONIBLE };
  const saisie = verifierIdee(titre, description);
  if ("erreur" in saisie) return { ok: false, erreur: saisie.erreur };
  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("idees")
    .rpc("submit_idea", { p_title: saisie.titre, p_description: saisie.description ?? "" });
  return resultat(data, error);
}

/** Soutenir une idée (vote positif) ou retirer son soutien. */
export async function soutenirIdee(id: string, soutenir: boolean): Promise<ResultatIdee> {
  const session = await getModuleSession("idees");
  if (!session) return { ok: false, erreur: INDISPONIBLE };
  if (!estUuid(id)) return { ok: false, erreur: INTROUVABLE };
  const supabase = await createClient();
  const { data, error } = await supabase.schema("idees").rpc("set_vote", { p_idea: id, p_vote: soutenir === true });
  return resultat(data, error);
}

/** Admin du CSE : statut et réponse d'une idée. */
export async function changerStatut(id: string, statut: string, reponse: string): Promise<ResultatIdee> {
  const session = await getModuleSession("idees");
  if (!session) return { ok: false, erreur: INDISPONIBLE };
  if (!estUuid(id)) return { ok: false, erreur: INTROUVABLE };
  if (!estStatut(statut)) return { ok: false, erreur: "Statut inconnu." };
  const texte = typeof reponse === "string" ? reponse.trim() : "";
  if (texte.length > REPONSE_MAX) return { ok: false, erreur: "La réponse ne doit pas dépasser 500 caractères." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("idees")
    .rpc("set_status", { p_idea: id, p_status: statut, p_response: texte });
  return resultat(data, error);
}

/** Retirer une idée : son auteur (idée « nouvelle ») ou un admin du CSE. */
export async function retirerIdee(id: string): Promise<ResultatRetrait> {
  const session = await getModuleSession("idees");
  if (!session) return { ok: false, erreur: INDISPONIBLE };
  if (!estUuid(id)) return { ok: false, erreur: INTROUVABLE };
  const supabase = await createClient();
  const { error } = await supabase.schema("idees").rpc("delete_idea", { p_idea: id });
  return error ? { ok: false, erreur: messageErreurBase(error) } : { ok: true };
}
