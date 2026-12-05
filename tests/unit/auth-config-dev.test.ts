// Config Auth de hub-dev appliquée par npm run auth:config:dev (T6c).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LIEN_MODELE,
  URI_ALLOW_LIST,
  autresFournisseursActifs,
  configAttendue,
  ecarts,
  modeleDepuisConfigToml,
  verifierModele,
} from "../../scripts/lib/auth-config.mjs";

test("config attendue : construite depuis config.toml et le modèle du dépôt", () => {
  const a = configAttendue();
  assert.equal(a.site_url, "https://hub.bressia.fr");
  assert.equal(a.uri_allow_list, "https://*.hub.bressia.fr/**,http://*.localhost:3000/**,http://localhost:3000/**");
  assert.equal(a.mailer_subjects_magic_link, "Votre lien de connexion");
  assert.equal(a.mailer_templates_magic_link_content, readFileSync("supabase/templates/connexion.html", "utf8"));
  assert.ok(a.mailer_templates_magic_link_content.includes(`href="${LIEN_MODELE}"`));
  // Seuls ces quatre réglages sont modifiés : rien sur les fournisseurs ni les inscriptions.
  assert.deepEqual(Object.keys(a).sort(), ["mailer_subjects_magic_link", "mailer_templates_magic_link_content", "site_url", "uri_allow_list"]);
});

test("adresses de retour : un seul niveau de sous-domaine sous hub.bressia.fr, rien d'autre en https", () => {
  for (const u of URI_ALLOW_LIST) assert.ok(u === "https://*.hub.bressia.fr/**" || u.startsWith("http://") && /localhost:3000\/\*\*$/.test(u), u);
});

test("modèle refusé s'il consomme le jeton à l'ouverture ou n'a pas de code", () => {
  const bon = `<a href="${LIEN_MODELE}">x</a> {{ .Token }}`;
  assert.doesNotThrow(() => verifierModele(bon));
  assert.throws(() => verifierModele(`<a href="{{ .ConfirmationURL }}">x</a> {{ .Token }}`));
  assert.throws(() => verifierModele(`<a href="${LIEN_MODELE}">x</a>`));
  assert.throws(() => verifierModele(`${bon} <a href="{{ .SiteURL }}">y</a>`));
  assert.throws(() => verifierModele(`<a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&amp;type=email">x</a> {{ .Token }}`));
});

test("sujet et chemin lus dans la section magic_link de config.toml", () => {
  assert.deepEqual(modeleDepuisConfigToml('[x]\na = 1\n[auth.email.template.magic_link]\nsubject = "S"\ncontent_path = "./t/m.html"\n\n[y]\nsubject = "Z"\n'), { subject: "S", path: "t/m.html" });
  assert.throws(() => modeleDepuisConfigToml("[auth.email.template.magic_link]\nsubject = \"S\"\n"));
});

test("écarts : liste d'adresses comparée sans ordre ; autres fournisseurs signalés", () => {
  assert.deepEqual(ecarts({ uri_allow_list: "a,b" }, { uri_allow_list: "b, a" }), []);
  assert.deepEqual(ecarts({ site_url: "x" }, { site_url: "y" }), [{ cle: "site_url", attendu: "x", obtenu: "y" }]);
  assert.deepEqual(ecarts({ site_url: "x" }, null), [{ cle: "site_url", attendu: "x", obtenu: undefined }]);
  assert.deepEqual(autresFournisseursActifs({ external_email_enabled: true, external_google_enabled: true, external_phone_enabled: false }), ["external_google_enabled"]);
});
