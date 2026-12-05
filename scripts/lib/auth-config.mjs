// Config Auth attendue sur hub-dev (T6c), construite depuis les fichiers du dépôt :
// le modèle du lien magique et son sujet sont ceux de supabase/config.toml (local, CI),
// pour qu'il n'existe qu'une seule source. Sans dépendance : testé seul
// (tests/unit/auth-config-dev.test.ts).
import { readFileSync } from "node:fs";

/** Lien attendu dans le modèle : page /auth/confirmer du CSE, qui ne consomme rien. */
export const LIEN_MODELE = "{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=email";

/** Adresses de retour autorisées (sous-domaines des CSE ; local en dev). */
export const URI_ALLOW_LIST = ["https://*.hub.bressia.fr/**", "http://*.localhost:3000/**", "http://localhost:3000/**"];

/**
 * Réglages appliqués en plus du modèle (mêmes valeurs que supabase/config.toml : enable_signup,
 * [auth.email] otp_expiry et otp_length, contrôlé par tests/unit/auth-config-dev.test.ts).
 * Inscriptions fermées : sans effet sur createUser (clé secrète) ni sur signInWithOtp pour
 * un compte existant (T5b, prouvé par les tests e2e de la CI, qui tournent avec enable_signup = false).
 */
export const APPLIQUES = {
  disable_signup: true,
  mailer_otp_exp: 900,
  mailer_otp_length: 6,
};

/** Service d'envoi Brevo, réglé à la main (mot de passe SMTP : docs/supabase-setup.md). */
export const SMTP = {
  smtp_host: "smtp-relay.brevo.com",
  smtp_admin_email: "noreply@bressia.fr",
};

/** Réglages vérifiés sans être modifiés (réglés à la main : docs/supabase-setup.md). */
export const VERIFIES = {
  ...SMTP,
  external_email_enabled: true,
  external_phone_enabled: false,
  external_anonymous_users_enabled: false,
  security_manual_linking_enabled: false,
};

/** Sujet et chemin du modèle « magic_link » lus dans supabase/config.toml. */
export function modeleDepuisConfigToml(toml) {
  const section = /^\[auth\.email\.template\.magic_link\]\n([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(toml)?.[1] ?? "";
  const subject = /^subject\s*=\s*"([^"]+)"/m.exec(section)?.[1];
  const path = /^content_path\s*=\s*"\.\/([^"]+)"/m.exec(section)?.[1];
  if (!subject || !path) throw new Error("Section [auth.email.template.magic_link] incomplète dans supabase/config.toml.");
  return { subject, path };
}

/**
 * Refuse un modèle qui consommerait le jeton à l'ouverture ou qui n'aurait pas le code.
 * {{ .RedirectTo }} ne contient jamais de « ? » : emailRedirectTo() refuse tout paramètre
 * (tests/unit/auth-rules.test.ts), et la Site URL de repli n'en a pas non plus.
 */
export function verifierModele(html) {
  const liens = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  if (liens.length !== 1 || liens[0] !== LIEN_MODELE) throw new Error(`Modèle : un seul lien attendu, « ${LIEN_MODELE} ».`);
  if (!html.includes("{{ .Token }}")) throw new Error("Modèle : le code {{ .Token }} manque.");
  if (/ConfirmationURL|SiteURL/.test(html)) throw new Error("Modèle : {{ .ConfirmationURL }} et {{ .SiteURL }} sont interdits.");
}

/** Corps du PATCH /v1/projects/{ref}/config/auth, depuis le dépôt (racine = dossier courant). */
export function configAttendue(racine = ".") {
  const { subject, path } = modeleDepuisConfigToml(readFileSync(`${racine}/supabase/config.toml`, "utf8"));
  const html = readFileSync(`${racine}/${path}`, "utf8");
  verifierModele(html);
  return {
    site_url: "https://hub.bressia.fr",
    uri_allow_list: URI_ALLOW_LIST.join(","),
    mailer_subjects_magic_link: subject,
    mailer_templates_magic_link_content: html,
    ...APPLIQUES,
  };
}

const normaliser = (cle, v) =>
  cle === "uri_allow_list" ? String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean).sort().join(",") : v;

/** Écarts entre attendu et obtenu : [{ cle, attendu, obtenu }] (vide si tout correspond). */
export function ecarts(attendu, obtenu) {
  return Object.keys(attendu)
    .filter((cle) => normaliser(cle, attendu[cle]) !== normaliser(cle, obtenu?.[cle]))
    .map((cle) => ({ cle, attendu: attendu[cle], obtenu: obtenu?.[cle] }));
}

/** Fournisseurs de connexion actifs autres que l'e-mail (doivent rester désactivés, T5c). */
export function autresFournisseursActifs(obtenu) {
  return Object.keys(obtenu ?? {}).filter(
    (k) => /^external_[a-z0-9_]+_enabled$/.test(k) && obtenu[k] === true && k !== "external_email_enabled",
  );
}
