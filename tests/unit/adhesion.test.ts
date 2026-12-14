// Règles de l'adhésion (T5b) : code d'invitation, empreinte d'IP, décision d'envoi,
// nom affiché, messages, client serveur et contrôle des secrets au build.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  CODE_ECHECS_PAR_EMAIL,
  CODE_ECHECS_PAR_IP,
  INVITATION_COOKIE,
  INVITATION_TTL_SECONDS,
  JOIN_ATTEMPT_LIMIT,
  MIN_RESPONSE_MS,
  TEXTES_ADHESION,
  attenteRestante,
  clientIp,
  decideEnvoi,
  defaultDisplayName,
  empreintesEchecsCode,
  essaiCodePermis,
  erreurAdhesion,
  ipFingerprint,
  normalizeDisplayName,
  normalizeInvitationCode,
} from "../../src/lib/adhesion.ts";

test("code d'invitation : format XXXX-XXXX, alphabet de la base, normalisé", () => {
  assert.equal(normalizeInvitationCode("DEMB-2345"), "DEMB-2345");
  assert.equal(normalizeInvitationCode(" demb-2345 "), "DEMB-2345");
  assert.equal(normalizeInvitationCode("de mb-23 45"), "DEMB-2345");
  // Caractères ambigus exclus par la base (0, O, 1, I, L), mauvaise longueur, sans tiret, injection.
  for (const bad of ["DEMO-2345", "DEMB-2340", "DEMB-1234", "DEMI-2345", "DEML-2345", "DEMB2345", "DEMB-234", "DEMB-23456",
    "DEMB_2345", "", null, undefined, "DEMB-2345&x=1", "<script>", "DEMB-2345\nX"]) {
    assert.equal(normalizeInvitationCode(bad), null, String(bad));
  }
});

test("cookie d'invitation : nom et durée (30 minutes)", () => {
  assert.equal(INVITATION_COOKIE, "hub_invitation");
  assert.equal(INVITATION_TTL_SECONDS, 1800);
});

test("IP : 1re valeur de x-forwarded-for, sinon x-real-ip, sinon « inconnue »", () => {
  const h = (o: Record<string, string>) => (n: string) => o[n] ?? null;
  assert.equal(clientIp(h({ "x-forwarded-for": "203.0.113.7, 10.0.0.1", "x-real-ip": "198.51.100.1" })), "203.0.113.7");
  assert.equal(clientIp(h({ "x-forwarded-for": "  ", "x-real-ip": " 198.51.100.1 " })), "198.51.100.1");
  assert.equal(clientIp(h({ "x-real-ip": "2001:db8::1" })), "2001:db8::1");
  assert.equal(clientIp(h({})), "inconnue");
});

test("empreinte de l'IP : HMAC-SHA256(IP, clé), 64 caractères hexadécimaux, sans l'IP", () => {
  const secret = "cle-de-test-0123456789-0123456789";
  const e = ipFingerprint("203.0.113.7", secret);
  assert.equal(e, createHmac("sha256", secret).update("203.0.113.7").digest("hex"));
  assert.match(e, /^[0-9a-f]{64}$/); // format exigé par platform.record_join_attempt
  assert.ok(!e.includes("203"), "l'IP n'apparaît pas");
  assert.equal(ipFingerprint("203.0.113.7", secret), e, "stable");
  assert.notEqual(ipFingerprint("203.0.113.8", secret), e, "autre IP → autre empreinte");
  assert.notEqual(ipFingerprint("203.0.113.7", secret + "x"), e, "autre clé → autre empreinte");
  assert.throws(() => ipFingerprint("203.0.113.7", ""), Error);
});

test("décision d'envoi : limite de 20 essais, création du compte seulement si can_join", () => {
  assert.equal(JOIN_ATTEMPT_LIMIT, 20);
  assert.deepEqual(decideEnvoi({ essais: 1, peutRejoindre: true }), { envoyer: true, creerCompte: true });
  assert.deepEqual(decideEnvoi({ essais: 20, peutRejoindre: true }), { envoyer: true, creerCompte: true });
  // T6d : sans place sur ce CSE (inconnue, membre d'un autre CSE, retiré) → ni envoi ni création.
  assert.deepEqual(decideEnvoi({ essais: 1, peutRejoindre: false }), { envoyer: false, creerCompte: false });
  assert.deepEqual(decideEnvoi({ essais: 20, peutRejoindre: false }), { envoyer: false, creerCompte: false });
  assert.deepEqual(decideEnvoi({ essais: 21, peutRejoindre: true }), { envoyer: false, creerCompte: false });
  assert.deepEqual(decideEnvoi({ essais: 21, peutRejoindre: false }), { envoyer: false, creerCompte: false });
  assert.deepEqual(decideEnvoi({ essais: null, peutRejoindre: true }), { envoyer: false, creerCompte: false });
});

test("temps de réponse minimal : 1,5 s quel que soit le chemin", () => {
  assert.equal(MIN_RESPONSE_MS, 1500);
  assert.equal(attenteRestante(1000, 1000), 1500);
  assert.equal(attenteRestante(1000, 2200), 300);
  assert.equal(attenteRestante(1000, 4000), 0);
});

test("nom affiché proposé : même règle que join_org (résultats relevés dans Postgres)", () => {
  // Paires obtenues avec l'expression de platform.join_org sur la base locale (T5b).
  const attendus: [string, string][] = [
    ["marie.dupont@a.test", "Marie Dupont"],
    ["jean_martin@a.test", "Jean Martin"],
    ["nomme@x.test", "Nomme"],
    ["jean-luc.o'brien@x.test", "Jean-Luc O'brien"],
    ["2pac.x9y@x.test", "2pac X9y"],
    ["ÉLODIE.çA@x.test", "Élodie Ça"],
    ["MAJ.UScule@x.test", "Maj Uscule"],
    ["a..b@x.test", "A  B"],
    [".@x.test", "Membre"],
    ["ab.".repeat(30) + "@x.test", "Ab ".repeat(20).trim()],
  ];
  for (const [email, nom] of attendus) assert.equal(defaultDisplayName(email), nom, email);
  assert.equal(normalizeDisplayName("  Camille  "), "Camille");
  assert.equal(normalizeDisplayName(null), "");
});

test("erreurs de join_org : clés fixes, jamais le texte dans l'URL", () => {
  assert.equal(erreurAdhesion("Votre adresse ne permet pas de rejoindre ce CSE. Demandez un code d'invitation à votre CSE."), "adhesion-refusee");
  assert.equal(erreurAdhesion("Trop de codes erronés. Réessayez dans une heure."), "adhesion-essais");
  assert.equal(erreurAdhesion("Ce compte appartient déjà à un autre CSE."), "adhesion-erreur");
  assert.equal(erreurAdhesion("permission denied"), "adhesion-erreur");
  assert.equal(erreurAdhesion(undefined), "adhesion-erreur");
  for (const texte of Object.values(TEXTES_ADHESION)) assert.ok(!/\btu\b|\bton\b|\bta\b/i.test(texte), `vouvoiement : ${texte}`);
});

test("clé secrète : seul src/lib/supabase/admin.ts la lit, avec import \"server-only\", pour cinq usages", () => {
  const fichiers = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? fichiers(join(dir, f)) : [join(dir, f)]));
  const admin = join("src", "lib", "supabase", "admin.ts");
  // Exception nommée : src/lib/supabase/kollex.ts, client de la base de KOLLEX (autre projet, sa propre
  // clé KOLLEX_SECRET_KEY), contrôlé à part dans tests/unit/kollex.test.ts.
  const kollex = join("src", "lib", "supabase", "kollex.ts");
  const lecteurs = fichiers("src").filter((f) => f !== kollex && /SUPABASE_SECRET_KEY|service_role|auth\.admin/.test(readFileSync(f, "utf8")));
  assert.deepEqual(lecteurs, [admin]);
  const texte = readFileSync(admin, "utf8");
  assert.match(texte, /^import "server-only";$/m);
  assert.deepEqual([...texte.matchAll(/^export (?:async )?function (\w+)/gm)].map((m) => m[1]), ["canJoin", "recordJoinAttempt", "countJoinAttempts", "createPendingAccount", "canAccessPlatform"]);
  assert.deepEqual([...texte.matchAll(/\.rpc\("(\w+)"/g)].map((m) => m[1]), ["can_join", "record_join_attempt", "count_join_attempts", "can_access_platform"]);
  // Compte créé confirmé (sinon Supabase refuse l'e-mail : inscriptions fermées) ;
  // la session n'existe qu'après le lien ou le code reçu à cette adresse.
  // Marque dans app_metadata (jamais user_metadata) : seuls ces comptes sont purgés (T6a).
  assert.match(texte, /createUser\(\{ email, email_confirm: true, app_metadata: \{ created_by: "hub_join" \} \}\)/);
  assert.ok(!/user_metadata/.test(texte.replace(/^\s*(\/\/|\*).*$/gm, "")), "aucune marque dans user_metadata");
  assert.match(texte, /error\.code !== "email_exists"/);
  // Importé seulement par les actions de connexion (serveur) : d'un CSE et de la plateforme ;
  // exceptions nommées : l'e-mail envoyé à la création d'une invitation (src/lib/email-invitation.ts)
  // et le compteur de codes faux (src/lib/essais-code.ts, audit du 13/12/2026).
  const emailInvitation = join("src", "lib", "email-invitation.ts");
  const essaisCode = join("src", "lib", "essais-code.ts");
  const importeurs = fichiers("src").filter((f) => f !== admin && readFileSync(f, "utf8").includes("@/lib/supabase/admin"));
  assert.deepEqual(
    importeurs.sort(),
    [join("src", "app", "connexion", "actions.ts"), join("src", "app", "plateforme", "connexion", "actions.ts"), emailInvitation, essaisCode].sort(),
  );
  assert.match(readFileSync(essaisCode, "utf8"), /^import "server-only";$/m);
  for (const f of importeurs.filter((f) => f !== emailInvitation && f !== essaisCode)) assert.match(readFileSync(f, "utf8"), /^"use server";/, f);
});

test("e-mail d'invitation : serveur seulement, après un « oui » de can_join, appelé par les seules actions d'invitation", () => {
  const fichiers = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? fichiers(join(dir, f)) : [join(dir, f)]));
  const source = join("src", "lib", "email-invitation.ts");
  const texte = readFileSync(source, "utf8");
  assert.match(texte, /^import "server-only";$/m);
  // Même ordre que /connexion : can_join refuse → rien (ni compte ni e-mail) ; envoi après la réponse.
  const code = texte.replace(/^\s*\/\/.*$/gm, "");
  assert.match(code, /after\(async \(\) => \{[\s\S]*if \(!\(await canJoin\(subdomain, email, null\)\)\) return;\s*await createPendingAccount\(email\);\s*await sendLoginEmail\(email, origin\);/);
  const appelants = fichiers("src").filter((f) => f !== source && readFileSync(f, "utf8").includes("@/lib/email-invitation"));
  assert.deepEqual(appelants.sort(), [join("src", "app", "admin", "invitations", "actions.ts"), join("src", "app", "plateforme", "actions.ts")].sort());
  for (const f of appelants) assert.match(readFileSync(f, "utf8"), /^"use server";/, f);
});

// Contrôle au build (scripts/check-server-secrets.mjs), lancé avec un environnement choisi.
function controle(env: Record<string, string>): { ok: boolean; sortie: string } {
  const r = spawnSync(process.execPath, ["scripts/check-server-secrets.mjs"], {
    env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv,
    encoding: "utf8",
  });
  return { ok: r.status === 0, sortie: `${r.stdout}${r.stderr}` };
}

test("build en production Vercel : échoue sans SUPABASE_SECRET_KEY ou JOIN_ATTEMPT_SECRET (32 caractères minimum)", () => {
  const cle = "x".repeat(32);
  // Variables publiques bien formées (contrôlées depuis T6b : tests/unit/production-env.test.ts).
  const prod = {
    VERCEL_ENV: "production",
    ROOT_DOMAIN: "hub.bressia.fr",
    NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnop.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    SUPABASE_ENV: "dev",
  };
  assert.equal(controle({ ...prod, SUPABASE_SECRET_KEY: "sb_secret_test", JOIN_ATTEMPT_SECRET: cle }).ok, true);
  const sansCle = controle({ ...prod, JOIN_ATTEMPT_SECRET: cle });
  assert.equal(sansCle.ok, false);
  assert.match(sansCle.sortie, /SUPABASE_SECRET_KEY est absente/);
  const sansSecret = controle({ ...prod, SUPABASE_SECRET_KEY: "sb_secret_test" });
  assert.equal(sansSecret.ok, false);
  assert.match(sansSecret.sortie, /JOIN_ATTEMPT_SECRET est absente/);
  const court = controle({ ...prod, SUPABASE_SECRET_KEY: "sb_secret_test", JOIN_ATTEMPT_SECRET: "x".repeat(31) });
  assert.equal(court.ok, false);
  assert.match(court.sortie, /trop courte \(31 caractères, 32 minimum\)/);
  assert.equal(controle({ ...prod, SUPABASE_SECRET_KEY: "sb_secret_test", JOIN_ATTEMPT_SECRET: `  ${"x".repeat(31)}  ` }).ok, false, "espaces non comptés");
});

test("build hors production (préversion, local, CI) : avertissement seulement", () => {
  for (const env of [{}, { VERCEL_ENV: "preview" }, { VERCEL_ENV: "development" }] as Record<string, string>[]) {
    const r = controle(env);
    assert.equal(r.ok, true, JSON.stringify(env));
    assert.match(r.sortie, /aucun e-mail/);
  }
});

test("codes et liens faux : seuils par IP et par adresse, empreintes distinctes (audit du 13/12/2026)", () => {
  const e = empreintesEchecsCode("203.0.113.7", "marie@acme.test", "s".repeat(32));
  assert.match(e.ip, /^[0-9a-f]{64}$/);
  assert.match(e.email ?? "", /^[0-9a-f]{64}$/);
  assert.notEqual(e.ip, ipFingerprint("203.0.113.7", "s".repeat(32)), "compteur des codes distinct de celui de l'étape 1");
  assert.equal(empreintesEchecsCode("203.0.113.7", null, "s".repeat(32)).email, null);
  assert.equal(essaiCodePermis({ ip: 0, email: 0 }), true);
  assert.equal(essaiCodePermis({ ip: CODE_ECHECS_PAR_IP - 1, email: CODE_ECHECS_PAR_EMAIL - 1 }), true);
  assert.equal(essaiCodePermis({ ip: CODE_ECHECS_PAR_IP, email: 0 }), false);
  assert.equal(essaiCodePermis({ ip: 0, email: CODE_ECHECS_PAR_EMAIL }), false);
  assert.equal(essaiCodePermis({ ip: 0, email: null }), true);
  // Chaque vérification (code ou lien) passe par le compteur, avant Supabase.
  for (const f of ["src/app/connexion/actions.ts", "src/app/auth/confirmer/actions.ts", "src/app/plateforme/connexion/actions.ts"]) {
    const t = readFileSync(f, "utf8");
    const verifs = t.split("verifyOtp(").length - 1;
    assert.ok(verifs >= 1, f);
    assert.equal(t.split("essaiPermis(").length - 1, verifs, `${f} : un contrôle par vérification`);
    assert.equal(t.split("noterEchec(").length - 1, verifs, `${f} : un échec noté par vérification`);
  }
});
