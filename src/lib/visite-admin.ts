// Visite guidée de l'administration (migration 24) : la visite est-elle encore à faire
// pour l'admin connecté ? Lue sous RLS, filtrée sur le CSE de la session (règle de
// CLAUDE.md). Étapes : src/lib/visite-admin-regles.ts.
import "server-only";
import { getSession } from "@/lib/session";
import { estAdminDuCse } from "@/lib/session-state";
import { createClient } from "@/lib/supabase/server";

/**
 * Vrai si l'admin du CSE de l'adresse n'a encore ni terminé ni passé la visite.
 * Faux pour tout autre compte, et si la lecture échoue (base pas encore migrée, par
 * exemple) : la visite ne doit jamais empêcher l'administration de s'afficher.
 */
export async function visiteAFaire(): Promise<boolean> {
  const session = await getSession();
  if (!estAdminDuCse(session)) return false;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("memberships")
    .select("admin_tour_done_at")
    .eq("user_id", session.membership.user_id)
    .eq("org_id", session.membership.org_id)
    .maybeSingle<{ admin_tour_done_at: string | null }>();
  if (error || !data) return false;
  return data.admin_tour_done_at === null;
}
