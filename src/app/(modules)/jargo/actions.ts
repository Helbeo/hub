"use server";

import { lireEtat, messageErreur, type EtatJargo } from "@/lib/jargo-regles";
import { getModuleSession } from "@/lib/modules";
import { createClient } from "@/lib/supabase/server";

type ResultatEssai = { etat: EtatJargo } | { erreur: string };

/**
 * Jouer un mot : jargo.submit_guess avec la session du compte (rôle authenticated).
 * La base fait tous les contrôles (CSE, module, 5 lettres, dictionnaire, 6 essais) et
 * calcule les couleurs ; on renvoie l'état de la partie ou un message à afficher.
 */
export async function jouerMot(mot: string): Promise<ResultatEssai> {
  const session = await getModuleSession("jargo");
  if (!session) return { erreur: messageErreur(undefined) };
  if (typeof mot !== "string" || mot.length > 20) return { erreur: messageErreur("Mot de 5 lettres attendu.") };

  const supabase = await createClient();
  const { data, error } = await supabase.schema("jargo").rpc("submit_guess", { p_word: mot });
  if (error) return { erreur: messageErreur(error.message) };
  const etat = lireEtat(data);
  if (!etat) return { erreur: messageErreur(undefined) };
  return { etat };
}
