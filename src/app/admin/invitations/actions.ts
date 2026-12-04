"use server";

// Invitations (T5c) : créées et révoquées par la base (create_invitation /
// revoke_invitation), qui vérifie à nouveau le rôle admin et journalise.
// Chaque action vérifie d'abord la session admin du CSE de l'adresse (une action
// est appelable sans passer par le layout de /admin).
import { refresh } from "next/cache";
import { getAdminSession } from "@/lib/espace-admin";
import { emailFacultatif, messageErreurBase, validerExpiration } from "@/lib/invitations";
import { lienCse } from "@/lib/liens-cse";
import { createClient } from "@/lib/supabase/server";

export type ResultatCreation =
  | { ok: true; type: "code"; code: string; lien: string | null }
  | { ok: true; type: "nominative"; email: string; lien: string | null }
  | { ok: false; erreur: string }
  | null;

export type ResultatRevocation = { ok: true } | { ok: false; erreur: string };

const REFUS = "Action réservée aux admins du CSE.";

/** Formulaire « Nouvelle invitation » (useActionState). */
export async function creerInvitation(_precedent: ResultatCreation, formData: FormData): Promise<ResultatCreation> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };

  // 30 jours par défaut (formulaire), 90 au plus : contrôlé ici aussi.
  const expiration = validerExpiration(formData.get("expiration"), new Date());
  if (!expiration.ok) return { ok: false, erreur: expiration.erreur };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_invitation", {
    p_email: emailFacultatif(formData.get("email")),
    p_expires_at: expiration.expiresAt,
  });
  if (error || !data) return { ok: false, erreur: messageErreurBase(error) };
  const cree = data as { code: string; email: string | null };

  refresh();
  if (cree.email) {
    // Nominative : la personne se connecte simplement sur la page de connexion du CSE.
    return { ok: true, type: "nominative", email: cree.email, lien: await lienCse(session.subdomain, "/connexion") };
  }
  return { ok: true, type: "code", code: cree.code, lien: await lienCse(session.subdomain, "/rejoindre", { code: cree.code }) };
}

/** Révocation, après confirmation dans le dialogue. */
export async function revoquerInvitation(id: string): Promise<ResultatRevocation> {
  const session = await getAdminSession();
  if (!session) return { ok: false, erreur: REFUS };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id))) {
    return { ok: false, erreur: "Invitation introuvable." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_invitation", { p_id: id });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true };
}
