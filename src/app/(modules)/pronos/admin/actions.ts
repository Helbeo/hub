"use server";

// Administration des concours PRONOS (P5a) : chaque action vérifie la garde du module,
// puis le rôle admin du CSE, puis appelle une fonction de P3 qui revérifie tout (admin
// du CSE de l'appelant, concours du CSE, barème figé dès l'ouverture, dates) et journalise.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { messageErreurBase } from "@/lib/invitations";
import { getModuleSession } from "@/lib/modules";
import { estAdminPronos, lireConcoursAdminUn } from "@/lib/pronos-admin";
import { parametresCreation, parametresReglages, texteReglement } from "@/lib/pronos-admin-regles";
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
