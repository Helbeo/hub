// Annonce du CSE (migration 21) : lue sous RLS (membres de leur CSE), filtrée en plus
// sur le CSE de la session (règle de CLAUDE.md : un super-admin voit tous les CSE).
import "server-only";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type Annonce = { message: string; updated_at: string };

/** Annonce du CSE de la session « ok » ; null sinon, ou s'il n'y en a pas. */
export async function annonceDuCse(): Promise<Annonce | null> {
  const session = await getSession();
  if (session?.kind !== "ok") return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("announcements")
    .select("message, updated_at")
    .eq("org_id", session.membership.org_id)
    .maybeSingle<Annonce>();
  if (error) throw new Error(error.message);
  return data ?? null;
}
