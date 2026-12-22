"use server";

// Calendrier commun des matchs (P6), dans la console : chaque action vérifie d'abord la session de
// super-admin sur admin.<domaine>, puis appelle une fonction de la migration 15 qui revérifie tout
// (super-admin, coup d'envoi, affiche, statut) et journalise.
// Aucun score ici : l'admin de chaque client saisit ceux de ses concours (/pronos/admin/scores).
import { refresh } from "next/cache";
import type { ResultatAdmin } from "@/app/(modules)/pronos/admin/actions";
import { messageErreurBase } from "@/lib/invitations";
import { lireStatutMatch } from "@/lib/pronos-editeur";
import { parametresAffiche, parametresCoupEnvoi, parametresStatut } from "@/lib/pronos-editeur-regles";
import { getSuperAdminSession } from "@/lib/super-admin";
import { createClient } from "@/lib/supabase/server";

const REFUS = "Action réservée au super-admin.";

async function pronos() {
  return (await createClient()).schema("pronos");
}

/** Statut du match (prévu, reporté, annulé), jamais de score : il se saisit chez chaque client. */
export async function enregistrerStatut(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  if (!(await getSuperAdminSession())) return { ok: false, erreur: REFUS };
  const p = parametresStatut(String(formData.get("match") ?? ""), (n) => formData.get(n));
  if (!p.ok) return p;
  const actuel = await lireStatutMatch(p.valeur.p_match);
  if (actuel === "en_cours" || actuel === "termine") {
    return { ok: false, erreur: "Ce match a déjà un résultat au catalogue : son statut ne change plus." };
  }
  const { error } = await (await pronos()).rpc("set_match_result", p.valeur);
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Statut enregistré." };
}

/** Nouveau coup d'envoi (match pas encore commencé). */
export async function deplacerMatch(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  if (!(await getSuperAdminSession())) return { ok: false, erreur: REFUS };
  const p = parametresCoupEnvoi(String(formData.get("match") ?? ""), (n) => formData.get(n), new Date());
  if (!p.ok) return p;
  const { error } = await (await pronos()).rpc("set_match_kickoff", p.valeur);
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Coup d'envoi déplacé." };
}

/** Affiche (phases finales). */
export async function enregistrerAffiche(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  if (!(await getSuperAdminSession())) return { ok: false, erreur: REFUS };
  const p = parametresAffiche(String(formData.get("match") ?? ""), (n) => formData.get(n));
  if (!p.ok) return p;
  const { error } = await (await pronos()).rpc("set_match_teams", p.valeur);
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Affiche enregistrée." };
}
