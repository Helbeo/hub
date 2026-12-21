"use server";

// Éditeur des scores (P6), dans la console : chaque action vérifie d'abord la session de
// super-admin sur admin.<domaine>, puis appelle une fonction de la migration 15 qui revérifie tout
// (super-admin, coup d'envoi, affiche, statut) et journalise. Les points suivent seuls
// (file de recalcul de P2).
import { refresh } from "next/cache";
import type { ResultatAdmin } from "@/app/(modules)/pronos/admin/actions";
import { messageErreurBase } from "@/lib/invitations";
import { parametresAffiche, parametresCoupEnvoi, parametresResultat } from "@/lib/pronos-editeur-regles";
import { getSuperAdminSession } from "@/lib/super-admin";
import { createClient } from "@/lib/supabase/server";

const REFUS = "Action réservée à l'Éditeur.";

async function pronos() {
  return (await createClient()).schema("pronos");
}

/** Statut et score du temps réglementaire. */
export async function enregistrerResultat(_precedent: ResultatAdmin, formData: FormData): Promise<ResultatAdmin> {
  if (!(await getSuperAdminSession())) return { ok: false, erreur: REFUS };
  const p = parametresResultat(String(formData.get("match") ?? ""), (n) => formData.get(n));
  if (!p.ok) return p;
  const { error } = await (await pronos()).rpc("set_match_result", p.valeur);
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: "Résultat enregistré : les points sont recalculés dans la minute." };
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
