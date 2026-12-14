// Client serveur à la clé secrète (rôle service_role) — SERVEUR UNIQUEMENT.
// Marqueur MODULE (chaîne utilisée par le code, donc conservée à la minification) :
// check-client-bundle vérifie qu'il n'apparaît dans aucun fichier envoyé au navigateur.
//
// Cinq usages, et seulement ceux-là (T5b, migrations 23 et 35) :
//   • canJoin            → platform.can_join (cette adresse peut-elle rejoindre ce CSE ?)
//   • recordJoinAttempt  → platform.record_join_attempt (essais avant connexion, codes faux)
//   • countJoinAttempts  → platform.count_join_attempts (codes faux de l'heure, sans rien enregistrer)
//   • createPendingAccount → auth.admin.createUser, seulement après un « oui » de canJoin
//     (les inscriptions publiques restent fermées) ;
//   • canAccessPlatform  → platform.can_access_platform (connexion à admin.<domaine> :
//     cette adresse est-elle celle d'un super-admin ?).
// Le client n'est pas exporté : aucun autre usage n'est possible sans modifier ce fichier.
import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "./env";

const MODULE = "hub-admin-serveur-uniquement";

function adminClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) throw new Error(`${MODULE} : SUPABASE_SECRET_KEY manquante (voir .env.example).`);
  const { url } = getSupabaseEnv();
  return createClient(url, secretKey, {
    db: { schema: "platform" },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** Vrai si join_org accepterait un compte vérifié ayant cette adresse (ne consomme rien). */
export async function canJoin(subdomain: string, email: string, code: string | null): Promise<boolean> {
  const { data, error } = await adminClient().rpc("can_join", { p_subdomain: subdomain, p_email: email, p_code: code });
  if (error) throw new Error(`can_join : ${error.message}`);
  return data === true;
}

/** Enregistre un essai (empreinte d'IP, CSE) et renvoie le nombre d'essais de l'heure. */
export async function recordJoinAttempt(ipHash: string, subdomain: string): Promise<number> {
  const { data, error } = await adminClient().rpc("record_join_attempt", { p_ip_hash: ipHash, p_subdomain: subdomain });
  if (error) throw new Error(`record_join_attempt : ${error.message}`);
  return Number(data);
}

/** Nombre d'essais enregistrés pour cette empreinte et ce CSE dans l'heure (n'enregistre rien). */
export async function countJoinAttempts(ipHash: string, subdomain: string): Promise<number> {
  const { data, error } = await adminClient().rpc("count_join_attempts", { p_ip_hash: ipHash, p_subdomain: subdomain });
  if (error) throw new Error(`count_join_attempts : ${error.message}`);
  return Number(data);
}

/**
 * Crée le compte, adresse marquée confirmée. Pourquoi : inscriptions fermées, Supabase
 * refuse tout e-mail de connexion à un compte NON confirmé (« signup_disabled »).
 * Sans danger : il n'existe aucun mot de passe, la seule façon d'ouvrir une session est
 * le lien ou le code envoyé à cette adresse — la possession de la boîte est donc
 * toujours prouvée avant tout accès (et join_org n'agit que pour une session ouverte).
 * Adresse déjà connue : sans effet, la suite est la même (même e-mail, même délai).
 * Marque « créé par le serveur » dans app_metadata (que seule la clé secrète peut
 * écrire ; jamais user_metadata, modifiable par l'utilisateur) : la purge des comptes
 * jamais utilisés (T6a, platform_private.purge_unused_accounts) ne touche qu'eux.
 */
export async function createPendingAccount(email: string): Promise<void> {
  const { error } = await adminClient().auth.admin.createUser({ email, email_confirm: true, app_metadata: { created_by: "hub_join" } });
  if (error && error.code !== "email_exists") console.warn(`Création de compte refusée (${error.code ?? error.status})`);
}

/** Vrai si cette adresse est celle d'un super-admin (connexion à l'espace de la plateforme ; ne consomme rien). */
export async function canAccessPlatform(email: string): Promise<boolean> {
  const { data, error } = await adminClient().rpc("can_access_platform", { p_email: email });
  if (error) throw new Error(`can_access_platform : ${error.message}`);
  return data === true;
}
