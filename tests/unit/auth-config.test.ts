// Verrou de sécurité (T5c) : seule la connexion par e-mail (lien ou code) est activée.
// Les comptes créés par le serveur sont confirmés d'office (T5b) : la seule preuve de
// possession de l'adresse est l'ouverture de session par le lien ou le code reçu.
// Toute autre méthode (mot de passe à l'inscription, anonyme, OAuth, téléphone, web3…)
// contournerait cette preuve : voir CLAUDE.md, Règles absolues.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/** Valeurs simples de config.toml : « section.clé » → valeur brute (commentaires ignorés). */
export function lireToml(texte: string): Map<string, string> {
  const valeurs = new Map<string, string>();
  let section = "";
  for (const brute of texte.split("\n")) {
    const ligne = brute.trim();
    if (!ligne || ligne.startsWith("#")) continue;
    const titre = /^\[\s*([^\]]+?)\s*\]$/.exec(ligne);
    if (titre) {
      section = titre[1].replace(/\s+/g, "").replace(/"/g, "");
      continue;
    }
    const kv = /^([A-Za-z0-9_."-]+)\s*=\s*(.*?)\s*(#.*)?$/.exec(ligne);
    if (kv) valeurs.set(`${section ? `${section}.` : ""}${kv[1].replace(/"/g, "")}`, kv[2]);
  }
  return valeurs;
}

// Les seuls interrupteurs de [auth…] qui ont le droit d'être activés.
const AUTORISES = new Set(["auth.enabled", "auth.enable_refresh_token_rotation", "auth.email.enabled"]);
// Interrupteurs qui doivent être écrits explicitement à false.
const FERMES = ["auth.enable_signup", "auth.enable_anonymous_sign_ins", "auth.enable_manual_linking"];
const INTERRUPTEUR = /(^|\.)(enabled|enroll_enabled|verify_enabled|enable_[a-z_]+)$/;

/** Problèmes de la section Auth : liste vide si seule la connexion par e-mail est possible. */
export function problemesAuth(texte: string): string[] {
  const v = lireToml(texte);
  const problemes: string[] = [];
  for (const [cle, valeur] of v) {
    if (!cle.startsWith("auth.") || !INTERRUPTEUR.test(cle)) continue;
    if (valeur !== "false" && !AUTORISES.has(cle)) problemes.push(`${cle} = ${valeur} (seule la connexion par e-mail est permise)`);
  }
  for (const cle of FERMES) if (v.get(cle) !== "false") problemes.push(`${cle} doit valoir false`);
  if (v.get("auth.email.enabled") !== "true") problemes.push("auth.email.enabled doit valoir true");
  return problemes;
}

test("config.toml : seule la connexion par e-mail (lien ou code) est activée", () => {
  assert.deepEqual(problemesAuth(readFileSync("supabase/config.toml", "utf8")), []);
});

test("le contrôle refuse toute autre méthode de connexion", () => {
  const base = readFileSync("supabase/config.toml", "utf8");
  const cas: [string, string, RegExp][] = [
    ["anonyme", base.replace(/^enable_anonymous_sign_ins = false$/m, "enable_anonymous_sign_ins = true"), /enable_anonymous_sign_ins/],
    ["inscriptions (mot de passe)", base.replace(/^enable_signup = false$/m, "enable_signup = true"), /enable_signup/],
    ["inscriptions absentes", base.replace(/^enable_signup = false$/m, ""), /enable_signup doit valoir false/],
    ["liaison manuelle", base.replace(/^enable_manual_linking = false$/m, "enable_manual_linking = true"), /enable_manual_linking/],
    ["SMS", base.replace(/(\[auth\.sms\]\n(?:.*\n)*?)enabled = false/, "$1enabled = true"), /auth\.sms\.enabled/],
    ["OAuth existant", base.replace(/(\[auth\.external\.apple\]\n)enabled = false/, "$1enabled = true"), /auth\.external\.apple\.enabled/],
    ["OAuth ajouté", `${base}\n[auth.external.google]\nenabled = true # essai\n`, /auth\.external\.google\.enabled/],
    ["clé pointée", `${base}\n[auth]\nexternal.github.enabled = true\n`, /auth\.external\.github\.enabled/],
    ["téléphone (MFA)", base.replace(/(\[auth\.mfa\.phone\]\n)enroll_enabled = false/, "$1enroll_enabled = true"), /auth\.mfa\.phone\.enroll_enabled/],
    ["web3", base.replace(/(\[auth\.web3\.solana\]\n)enabled = false/, "$1enabled = true"), /auth\.web3\.solana\.enabled/],
    ["tiers", base.replace(/(\[auth\.third_party\.clerk\]\n)enabled = false/, "$1enabled = true"), /auth\.third_party\.clerk\.enabled/],
    ["fournisseur e-mail coupé", base.replace(/(\[auth\.email\]\n(?:.*\n)*?)enabled = true/, "$1enabled = false"), /auth\.email\.enabled doit valoir true/],
  ];
  for (const [nom, texte, attendu] of cas) {
    assert.notEqual(texte, base, `${nom} : le cas modifie bien le fichier`);
    const p = problemesAuth(texte);
    assert.ok(p.some((m) => attendu.test(m)), `${nom} : ${JSON.stringify(p)}`);
  }
  // Hors de la section Auth, rien n'est contrôlé (Studio, Realtime…).
  assert.deepEqual(problemesAuth(base.replace(/(\[studio\]\n)enabled = true/, "$1enabled = false")), []);
});
