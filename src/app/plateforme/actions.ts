"use server";

// Espace de la plateforme (admin.<domaine>, migration 22) : création d'un client et nouvelle invitation de son
// premier admin. Chaque action vérifie d'abord que la session est celle d'un super-admin
// (une action est appelable sans passer par le layout), puis appelle une fonction de la
// base qui revérifie tout (super-admin, règles, tout ou rien) et journalise.
import { refresh } from "next/cache";
import { messageErreurBase, dateLongue } from "@/lib/invitations";
import { lienCse } from "@/lib/liens-cse";
import { messageBienvenueAdmin, parametresClient, typeClient, type TypeClient } from "@/lib/clients-regles";
import { getSuperAdminSession } from "@/lib/super-admin";
import { createClient } from "@/lib/supabase/server";

const REFUS = "Action réservée aux super-admins.";

export type ClientCree = {
  nom: string;
  type: TypeClient;
  sousDomaine: string;
  lienAccueil: string | null;
  lienConnexion: string | null;
  email: string;
  expireLe: string;
  message: string;
  /** Kollex coché : à créer à part côté Kollex (base séparée). */
  avecKollex: boolean;
};

export type ResultatCreation = { ok: true; client: ClientCree } | { ok: false; erreur: string } | null;

/** Formulaire « Nouveau client » (useActionState). */
export async function creerClient(_precedent: ResultatCreation, formData: FormData): Promise<ResultatCreation> {
  if (!(await getSuperAdminSession())) return { ok: false, erreur: REFUS };
  const p = parametresClient((n) => formData.get(n), (n) => formData.getAll(n));
  if (!p.ok) return p;

  const { data, error } = await (await createClient()).rpc("create_client", p.valeur);
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  const r = data as { subdomain: string; kind: string; expires_at: string };

  const [lienAccueil, lienConnexion] = await Promise.all([lienCse(r.subdomain, "/"), lienCse(r.subdomain, "/connexion")]);
  const expireLe = dateLongue(r.expires_at);
  refresh();
  return {
    ok: true,
    client: {
      nom: p.valeur.p_name,
      type: typeClient(r.kind),
      sousDomaine: r.subdomain,
      lienAccueil,
      lienConnexion,
      email: p.valeur.p_admin_email,
      expireLe,
      avecKollex: p.valeur.p_modules.includes("kollex"),
      message: messageBienvenueAdmin({ nom: p.valeur.p_name, lien: lienConnexion ?? r.subdomain, email: p.valeur.p_admin_email, expireLe }),
    },
  };
}

export type ResultatInvitation = { ok: true; message: string } | { ok: false; erreur: string } | null;

/** Nouvelle invitation du premier admin d'un client (l'invitation en cours est révoquée). */
export async function reinviterAdmin(_precedent: ResultatInvitation, formData: FormData): Promise<ResultatInvitation> {
  if (!(await getSuperAdminSession())) return { ok: false, erreur: REFUS };
  const sousDomaine = String(formData.get("sous_domaine") ?? "");
  const email = String(formData.get("email_admin") ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, erreur: "Adresse e-mail invalide." };

  const { data, error } = await (await createClient()).rpc("invite_client_admin", { p_subdomain: sousDomaine, p_email: email });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: `Invitation créée pour ${email}, valable jusqu'au ${dateLongue((data as { expires_at: string }).expires_at)}.` };
}
