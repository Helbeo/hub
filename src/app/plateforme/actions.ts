"use server";

// Espace de la plateforme (admin.<domaine>, migrations 22, 25 et 43) : création d'un client,
// nouvelle invitation de son premier admin, modules ouverts et suppression d'un client. Chaque action vérifie d'abord que la session est celle d'un super-admin
// (une action est appelable sans passer par le layout), puis appelle une fonction de la
// base qui revérifie tout (super-admin, règles, tout ou rien) et journalise.
import { refresh } from "next/cache";
import { messageErreurBase, dateLongue } from "@/lib/invitations";
import { envoyerEmailInvitation } from "@/lib/email-invitation";
import { lienCse } from "@/lib/liens-cse";
import { messageBienvenueAdmin, parametresClient, typeClient, type TypeClient } from "@/lib/clients-regles";
import { creationKollexDemandee, demandeKollex, messageOuvertureKollex, messageSuppressionKollex, type ResultatKollex } from "@/lib/kollex-regles";
import { getSuperAdminSession } from "@/lib/super-admin";
import { BUCKET_PHOTOS as BUCKET_PHOTOS_ANNONCES } from "@/lib/annonces-regles";
import { BUCKET_DOCUMENTS } from "@/lib/elections-regles";
import { BUCKET_PHOTOS } from "@/lib/elus-regles";
import { BUCKET_COMPTES_RENDUS } from "@/lib/reunions-regles";
import { BUCKET_DROITS } from "@/lib/droits-regles";
import { creerCseKollex, kollexConfigure, supprimerCseKollex } from "@/lib/supabase/kollex";
import { BUCKET_IMAGES } from "@/lib/evenements-regles";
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
  /** Kollex coché : création du CSE dans la base de Kollex (null si Kollex n'est pas coché). */
  kollex: ResultatKollex | null;
  /** Domaines e-mail saisis (pour « Réessayer » la création Kollex). */
  domaines: string[];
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

  // Kollex (base séparée) : après la création dans le HUB, qui n'est pas annulée si Kollex échoue
  // (le super-admin peut réessayer depuis le récapitulatif).
  const kollex = p.valeur.p_modules.includes("kollex") ? await creerKollex(r.subdomain, p.valeur.p_name, p.valeur.p_admin_email, p.valeur.p_email_domains) : null;

  await envoyerEmailInvitation(r.subdomain, p.valeur.p_admin_email);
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
      kollex,
      domaines: p.valeur.p_email_domains,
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
  await envoyerEmailInvitation(sousDomaine, email);
  refresh();
  return { ok: true, message: `Invitation créée pour ${email}, valable jusqu'au ${dateLongue((data as { expires_at: string }).expires_at)}. Un e-mail de connexion lui est envoyé.` };
}

export type ResultatModules = { ok: true; message: string } | { ok: false; erreur: string } | null;

/**
 * Modules ouverts à un client existant (migration 43) : la liste cochée remplace la précédente.
 * Kollex ouvert à cette occasion : son CSE est d'abord créé dans la base de Kollex (décision du
 * 22/12/2026). En cas d'échec, rien n'est enregistré : jamais de tuile vers un CSE absent, et il
 * suffit de renvoyer le formulaire (la création reprend où elle s'était arrêtée).
 */
export async function enregistrerModules(_precedent: ResultatModules, formData: FormData): Promise<ResultatModules> {
  if (!(await getSuperAdminSession())) return { ok: false, erreur: REFUS };
  const supabase = await createClient();
  const sousDomaine = String(formData.get("sous_domaine") ?? "");
  const modules = formData.getAll("modules").filter((m): m is string => typeof m === "string");

  const email = String(formData.get("email_admin_kollex") ?? "").trim().toLowerCase();
  let kollex: ResultatKollex | null = null;
  if (kollexConfigure() && modules.includes("kollex") && formData.get("creer_kollex") === "1") {
    // Nom, domaines et modules actuels lus en base, jamais dans le formulaire.
    const client = await clientDuHub(supabase, sousDomaine);
    if (!client) return { ok: false, erreur: "Client introuvable. Rechargez la page." };
    if (creationKollexDemandee({ avant: client.modules ?? [], apres: modules, caseCochee: true })) {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, erreur: "Adresse e-mail de l'admin Kollex invalide." };
      kollex = await creerKollex(client.subdomain, client.name, email, client.email_domains ?? []);
      if (kollex.statut === "erreur") return { ok: false, erreur: `${kollex.erreur} Les modules n'ont pas été modifiés.` };
    }
  }

  const { error } = await supabase.rpc("set_client_modules", { p_subdomain: sousDomaine, p_modules: modules });
  if (error) return { ok: false, erreur: messageErreurBase(error) };
  refresh();
  return { ok: true, message: `Modules enregistrés.${messageOuvertureKollex(kollex, email)}` };
}

async function creerKollex(sousDomaine: string, nom: string, emailAdmin: string, domaines: string[]): Promise<ResultatKollex> {
  const d = demandeKollex({ sousDomaine, nom, emailAdmin, domaines });
  return d ? creerCseKollex(d) : { statut: "erreur", erreur: "Sous-domaine, nom ou adresse refusés par Kollex." };
}

/** « Réessayer » la création du CSE dans Kollex (récapitulatif d'un client créé). */
export async function reessayerKollex(_precedent: ResultatKollex | null, formData: FormData): Promise<ResultatKollex | null> {
  if (!(await getSuperAdminSession())) return { statut: "erreur", erreur: REFUS };
  return creerKollex(
    String(formData.get("sous_domaine") ?? ""),
    String(formData.get("nom") ?? ""),
    String(formData.get("email_admin") ?? ""),
    String(formData.get("domaines") ?? "").split(",").filter(Boolean),
  );
}

export type ResultatSuppression = { ok: true; message: string } | { ok: false; erreur: string; sousDomaine: string } | null;

/**
 * Suppression d'un client (migration 25) : la base vérifie le super-admin et la
 * confirmation (le sous-domaine saisi à nouveau), efface le client, toutes ses données
 * et les comptes de ses membres, et journalise. Puis les images de ses événements et les
 * photos de ses élus sont retirées du stockage (dossier du client) ; un échec ici laisse des fichiers privés
 * orphelins, sans effet sur la suppression.
 */
export async function supprimerClient(_precedent: ResultatSuppression, formData: FormData): Promise<ResultatSuppression> {
  if (!(await getSuperAdminSession())) return { ok: false, erreur: REFUS, sousDomaine: "" };
  const sousDomaine = String(formData.get("sous_domaine") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");

  const supabase = await createClient();
  // Kollex actif pour ce client ? Lu AVANT la suppression (ensuite le client n'existe plus).
  const kollexActif = await kollexActifPour(supabase, sousDomaine);
  const { data, error } = await supabase.rpc("delete_client", { p_subdomain: sousDomaine, p_confirmation: confirmation });
  if (error) return { ok: false, erreur: messageErreurBase(error), sousDomaine };
  const r = data as { org_id: string; subdomain: string; members: number; accounts_deleted: number };

  // Images des événements (migration 20), photos des élus (migration 31) et documents des élus
  // (professions de foi, migration 32) comptes rendus (migration 33) et documents de « Vos droits » (migration 34) : dossier du client.
  for (const bucket of [BUCKET_IMAGES, BUCKET_PHOTOS, BUCKET_DOCUMENTS, BUCKET_COMPTES_RENDUS, BUCKET_DROITS]) {
    try {
      const stockage = supabase.storage.from(bucket);
      for (;;) {
        const { data: fichiers, error: e } = await stockage.list(r.org_id, { limit: 100 });
        if (e) throw new Error(e.message);
        if (!fichiers || fichiers.length === 0) break;
        const { error: e2 } = await stockage.remove(fichiers.map((f) => `${r.org_id}/${f.name}`));
        if (e2) throw new Error(e2.message);
      }
    } catch (e) {
      console.error(`Suppression d'un client, fichiers de ${bucket} : ${e instanceof Error ? e.message : "erreur"}`);
    }
  }

  // Photos des petites annonces (migration 29) : un sous-dossier par membre.
  try {
    const stockage = supabase.storage.from(BUCKET_PHOTOS_ANNONCES);
    for (let tour = 0; tour < 50; tour++) {
      const { data: dossiers, error: e } = await stockage.list(r.org_id, { limit: 100 });
      if (e) throw new Error(e.message);
      if (!dossiers || dossiers.length === 0) break;
      for (const dossier of dossiers) {
        const { data: fichiers, error: e2 } = await stockage.list(`${r.org_id}/${dossier.name}`, { limit: 1000 });
        if (e2) throw new Error(e2.message);
        if (fichiers?.length) {
          const { error: e3 } = await stockage.remove(fichiers.map((f) => `${r.org_id}/${dossier.name}/${f.name}`));
          if (e3) throw new Error(e3.message);
        }
      }
    }
  } catch (e) {
    console.error(`Suppression d'un client, photos des annonces : ${e instanceof Error ? e.message : "erreur"}`);
  }

  // Kollex (base séparée) : son CSE de même sous-domaine est supprimé aussi (décision du 09/12/2026),
  // seulement si le module Kollex était actif pour ce client (audit du 13/12/2026) : un CSE
  // Kollex qui porte la même adresse sans être relié au HUB n'est jamais touché.
  const suppressionKollex = kollexActif
    ? await supprimerCseKollex(r.subdomain)
    : { statut: kollexConfigure() ? ("non_relie" as const) : ("non_configure" as const) };
  const kollex = messageSuppressionKollex(suppressionKollex, r.subdomain);

  refresh();
  const comptes = r.accounts_deleted;
  return {
    ok: true,
    message: `Client « ${r.subdomain} » supprimé, avec ${comptes} compte${comptes > 1 ? "s" : ""} de salarié${comptes > 1 ? "s" : ""}.${kollex}`,
  };
}

type ClientHub = { subdomain: string; name: string; email_domains: string[] | null; modules: string[] | null };

/** Client du HUB par son sous-domaine (list_clients, super-admins) ; null s'il est introuvable ou illisible. */
async function clientDuHub(supabase: Awaited<ReturnType<typeof createClient>>, sousDomaine: string): Promise<ClientHub | null> {
  const { data, error } = await supabase.rpc("list_clients");
  if (error) return null;
  const sd = sousDomaine.trim().toLowerCase();
  return (data as ClientHub[] | null)?.find((c) => c.subdomain === sd) ?? null;
}

/** Vrai si le module Kollex est actif pour ce client. Doute → faux : rien n'est supprimé dans Kollex. */
async function kollexActifPour(supabase: Awaited<ReturnType<typeof createClient>>, sousDomaine: string): Promise<boolean> {
  return (await clientDuHub(supabase, sousDomaine))?.modules?.includes("kollex") ?? false;
}
