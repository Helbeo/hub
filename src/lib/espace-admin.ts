// Garde de l'espace d'administration (T5c) — une seule règle : estAdminDuCse.
// Appelée par le layout de /admin, par CHAQUE page et par CHAQUE action de /admin
// (contrôlé par tests/unit/invitations.test.ts) : selon la documentation de Next.js,
// un layout n'empêche pas la page de s'exécuter ni d'apparaître dans la réponse.
// La base vérifie encore le rôle (RLS, create_invitation, revoke_invitation).
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { estAdminDuCse } from "@/lib/session-state";

/** Session admin du CSE de l'adresse, ou null. */
export async function getAdminSession() {
  const session = await getSession();
  return estAdminDuCse(session) ? session : null;
}

/** Session admin du CSE de l'adresse ; sinon page « introuvable » (aucune redirection). */
export async function exigerAdmin() {
  const session = await getAdminSession();
  if (!session) notFound();
  return session;
}
