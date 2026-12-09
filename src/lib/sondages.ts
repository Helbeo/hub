// Lectures du module SONDAGES (migration 28), après la garde du module.
// Les sondages, les votes de l'appelant et les totaux passent par sondages.get_polls()
// (la base vérifie le CSE, le module et la visibilité des résultats ; jamais qui a voté
// quoi) : aucune lecture directe de table ici.
import "server-only";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { estAdminDuCse } from "@/lib/session-state";
import { lireSondages, type Sondage } from "@/lib/sondages-regles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const estUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Session admin du CSE, ou page « introuvable » (même réponse qu'un module inactif). */
export function exigerAdminSondages<S>(session: S): S {
  if (!estAdminDuCse(session as never)) notFound();
  return session;
}

/** Sondages du CSE de la session (get_polls). */
export async function lireLesSondages(): Promise<Sondage[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.schema("sondages").rpc("get_polls");
  if (error) throw new Error(error.message);
  const sondages = lireSondages(data);
  if (!sondages) throw new Error("Réponse inattendue de get_polls.");
  return sondages;
}

/** Un sondage du CSE (avec totaux : appelé par un admin), ou null. */
export async function lireUnSondage(id: string): Promise<Sondage | null> {
  if (!estUuid(id)) return null;
  return (await lireLesSondages()).find((s) => s.id === id) ?? null;
}
