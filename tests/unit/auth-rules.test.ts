// Règles de la connexion (T4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  CONFIRM_PATH,
  brandColor,
  emailRedirectTo,
  normalizeEmail,
  normalizeOtpCode,
  normalizeTokenHash,
  orgLoginUrl,
  phraseAppartenance,
  roleLabel,
} from "../../src/lib/auth-rules.ts";

test("adresse de retour : jamais de paramètre ni d'ancre (le modèle ajoute « ?token_hash=… »)", () => {
  for (const origin of ["http://demo-a.localhost:3000", "http://demo-a.localhost:3100", "https://demo-a.hub.example", "https://hub-git-main.vercel.app"]) {
    const r = emailRedirectTo(origin);
    assert.equal(r, `${origin}${CONFIRM_PATH}`);
    assert.ok(!r.includes("?") && !r.includes("#") && !r.includes("&"), r);
  }
  // Une origine avec chemin, paramètre, ancre ou identifiants est refusée.
  for (const bad of ["http://a.localhost:3000/", "http://a.localhost:3000?x=1", "http://a.localhost:3000#x", "https://u:p@a.hub.example", "javascript:alert(1)", "", "a.localhost:3000"]) {
    assert.throws(() => emailRedirectTo(bad), Error, bad);
  }
});

test("modèle d'e-mail : lien « {{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email » et code {{ .Token }}", () => {
  const html = readFileSync("supabase/templates/connexion.html", "utf8");
  const liens = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(liens, ["{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=email"]);
  assert.ok(html.includes("{{ .Token }}"));
  assert.ok(!/ConfirmationURL|SiteURL/.test(html), "pas de lien vers l'API Supabase ni vers le domaine racine");
  const toml = readFileSync("supabase/config.toml", "utf8");
  assert.match(toml, /\[auth\.email\.template\.magic_link\][^[]*content_path = "\.\/supabase\/templates\/connexion\.html"/);
  // T5b : un compte tout juste créé reçoit « Confirm signup » : même sujet, même modèle.
  assert.match(toml, /\[auth\.email\.template\.confirmation\]\nsubject = "Votre lien de connexion"\ncontent_path = "\.\/supabase\/templates\/connexion\.html"/);
  assert.match(toml, /^otp_expiry = 900$/m);
  assert.match(toml, /^enable_signup = false$/m);
  // Copie exacte à reporter sur hub-dev (docs/supabase-setup.md).
  assert.ok(readFileSync("docs/supabase-setup.md", "utf8").includes("```html\n" + html.trimEnd() + "\n```"), "modèle de supabase-setup.md identique");
});

test("l'e-mail n'est envoyé que par sendLoginEmail, avec emailRedirectTo() et shouldCreateUser: false", () => {
  const fichiers = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? fichiers(join(dir, f)) : [join(dir, f)]));
  const appels = fichiers("src").filter((f) => /signInWithOtp|emailRedirectTo:/.test(readFileSync(f, "utf8")));
  assert.deepEqual(appels, [join("src", "lib", "supabase", "otp.ts")]);
  const otp = readFileSync(appels[0], "utf8");
  assert.match(otp, /shouldCreateUser: false, emailRedirectTo: emailRedirectTo\(origin\)/);
  assert.match(otp, /flowType: "implicit"/);
});

test("e-mail : normalisé, invalide → null", () => {
  assert.equal(normalizeEmail("  Membre@Demo-A.test "), "membre@demo-a.test");
  for (const bad of ["", "membre", "a@b", "a b@c.fr", "<a@b.fr>", null, undefined, "x".repeat(250) + "@a.fr"]) {
    assert.equal(normalizeEmail(bad), null, String(bad));
  }
});

test("code : 6 chiffres, espaces tolérés", () => {
  assert.equal(normalizeOtpCode("123456"), "123456");
  assert.equal(normalizeOtpCode(" 123 456 "), "123456");
  for (const bad of ["12345", "1234567", "12345a", "", null]) assert.equal(normalizeOtpCode(bad), null, String(bad));
});

test("token_hash : format strict", () => {
  assert.equal(normalizeTokenHash("928d103bb75aff15219ec9e77910ec025b30a02b30926fef3652c42a"), "928d103bb75aff15219ec9e77910ec025b30a02b30926fef3652c42a");
  for (const bad of ["", "court", "abc def ghi jkl mno", "x".repeat(201), "<script>alert(1)</script>xxxxx", null]) {
    assert.equal(normalizeTokenHash(bad), null, String(bad));
  }
});

test("couleur du CSE : #rrggbb uniquement (aucune injection CSS)", () => {
  assert.equal(brandColor({ couleur: "#2563EB" }), "#2563eb");
  for (const bad of [{}, null, { couleur: "red" }, { couleur: "#fff" }, { couleur: "#000000; background:url(x)" }, { couleur: 12 }, "x"]) {
    assert.equal(brandColor(bad), null, JSON.stringify(bad));
  }
});

test("rôle affiché", () => {
  assert.equal(roleLabel("admin"), "admin");
  assert.equal(roleLabel("member"), "membre");
});

test("« Votre compte appartient au CSE X » sans doubler « CSE »", () => {
  assert.equal(phraseAppartenance("Airbus"), "Votre compte appartient au CSE Airbus");
  assert.equal(phraseAppartenance("CSE Démo A"), "Votre compte appartient au CSE Démo A");
  assert.equal(phraseAppartenance("cse de l'usine"), "Votre compte appartient au cse de l'usine");
  assert.equal(phraseAppartenance("Csebat"), "Votre compte appartient au CSE Csebat");
});

test("lien vers la connexion du CSE du compte", () => {
  const base = { subdomain: "demo-a", protocol: "https:" as const, dev: false };
  assert.equal(orgLoginUrl({ ...base, rootDomain: "hub.example", host: "demo-b.hub.example" }), "https://demo-a.hub.example/connexion");
  assert.equal(
    orgLoginUrl({ ...base, protocol: "http:", rootDomain: "localhost:3000", host: "demo-b.localhost:3000", dev: true }),
    "http://demo-a.localhost:3000/connexion",
  );
  // Préversion Vercel (dev, pas de sous-domaine) : ?cse=.
  assert.equal(orgLoginUrl({ ...base, rootDomain: "hub.example", host: "hub-git-x.vercel.app", dev: true }), "https://hub-git-x.vercel.app/connexion?cse=demo-a");
  // Production hors domaine racine : jamais ?cse=, toujours le sous-domaine.
  assert.equal(orgLoginUrl({ ...base, rootDomain: "hub.example", host: "hub.vercel.app" }), "https://demo-a.hub.example/connexion");
  assert.equal(orgLoginUrl({ ...base, host: "hub.vercel.app" }), null);
});
