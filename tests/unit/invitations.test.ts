// Administration des invitations (T5c) : statut, code affiché, expiration, liens,
// domaines, et présence de la garde dans chaque page et action de /admin.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { orgLoginUrl, orgUrl } from "../../src/lib/auth-rules.ts";
import {
  EXPIRATION_MAX_JOURS,
  EXPIRATION_PAR_DEFAUT_JOURS,
  MESSAGES_EXPIRATION,
  ajouterJours,
  aujourdhuiParis,
  bornesExpiration,
  codeAffiche,
  emailFacultatif,
  messageErreurBase,
  phraseDomaines,
  statutInvitation,
  typeInvitation,
  validerExpiration,
} from "../../src/lib/invitations.ts";
import { classifySession, estAdminDuCse } from "../../src/lib/session-state.ts";

const T = new Date("2026-12-04T10:00:00Z");

test("statut : révoquée, sinon utilisée, sinon expirée, sinon active", () => {
  const base = { expires_at: "2026-12-05T00:00:00Z", used_at: null, revoked_at: null };
  assert.equal(statutInvitation(base, T), "active");
  assert.equal(statutInvitation({ ...base, used_at: "2026-12-01T00:00:00Z" }, T), "utilisee");
  assert.equal(statutInvitation({ ...base, revoked_at: "2026-12-01T00:00:00Z" }, T), "revoquee");
  assert.equal(statutInvitation({ ...base, expires_at: "2026-12-04T10:00:00Z" }, T), "expiree");
  assert.equal(statutInvitation({ ...base, expires_at: "2026-12-01T00:00:00Z", used_at: "2026-11-30T00:00:00Z" }, T), "utilisee");
  assert.equal(typeInvitation({ email: "a@b.fr" }), "nominative");
  assert.equal(typeInvitation({ email: null }), "code");
});

test("code affiché : en clair si active, sinon 4 premiers caractères", () => {
  assert.equal(codeAffiche("DEMB-2345", "active"), "DEMB-2345");
  for (const s of ["utilisee", "expiree", "revoquee"] as const) assert.equal(codeAffiche("DEMB-2345", s), "DEMB-…");
  assert.equal(codeAffiche(null, "active"), "");
});

test("expiration : 30 jours par défaut, 90 au plus, fin de journée heure de Paris", () => {
  assert.equal(EXPIRATION_PAR_DEFAUT_JOURS, 30);
  assert.equal(EXPIRATION_MAX_JOURS, 90);
  assert.deepEqual(bornesExpiration(T), { min: "2026-12-04", defaut: "2027-01-03", max: "2027-03-04" });
  // Le jour se lit à Paris : 23 h 30 UTC le 31 décembre = 1er janvier à Paris.
  assert.equal(aujourdhuiParis(new Date("2026-12-31T23:30:00Z")), "2027-01-01");
  assert.equal(ajouterJours("2028-02-28", 1), "2028-02-29");
  assert.deepEqual(validerExpiration("2027-01-03", T), { ok: true, expiresAt: "2027-01-03 23:59:59 Europe/Paris" });
  assert.deepEqual(validerExpiration(" 2026-12-04 ", T), { ok: true, expiresAt: "2026-12-04 23:59:59 Europe/Paris" });
  assert.deepEqual(validerExpiration("2027-03-04", T), { ok: true, expiresAt: "2027-03-04 23:59:59 Europe/Paris" });
  assert.deepEqual(validerExpiration("2027-03-05", T), { ok: false, erreur: MESSAGES_EXPIRATION.tropLoin });
  assert.deepEqual(validerExpiration("2026-12-03", T), { ok: false, erreur: MESSAGES_EXPIRATION.passee });
  for (const bad of ["", null, undefined, "2027-02-30", "03/01/2027", "2027-1-3", "2027-01-03T00:00", "2027-01-03' or 1=1"]) {
    assert.deepEqual(validerExpiration(bad, T), { ok: false, erreur: MESSAGES_EXPIRATION.format }, String(bad));
  }
});

test("adresse facultative, messages de la base", () => {
  assert.equal(emailFacultatif("  "), null);
  assert.equal(emailFacultatif(null), null);
  assert.equal(emailFacultatif(" A@b.fr "), "A@b.fr");
  assert.equal(messageErreurBase({ code: "P0001", message: "Adresse e-mail invalide." }), "Adresse e-mail invalide.");
  assert.equal(messageErreurBase({ code: "42501", message: "Action réservée aux admins du CSE." }), "Action réservée aux admins du CSE.");
  assert.equal(messageErreurBase({ code: "PGRST202", message: "détail technique" }), "Action impossible pour le moment. Réessayez.");
  assert.equal(messageErreurBase(null), "Action impossible pour le moment. Réessayez.");
});

test("domaines autorisés, en phrase", () => {
  assert.equal(phraseDomaines(["demo-a.test"]), "Les adresses @demo-a.test peuvent rejoindre sans invitation.");
  assert.equal(phraseDomaines(["a.fr", "b.fr", "c.fr"]), "Les adresses @a.fr, @b.fr et @c.fr peuvent rejoindre sans invitation.");
  assert.equal(phraseDomaines([]), "Aucun domaine : seules les invitations permettent de rejoindre.");
  assert.equal(phraseDomaines(null), "Aucun domaine : seules les invitations permettent de rejoindre.");
});

test("liens : sous-domaine du CSE ; ?cse= seulement en dev hors domaine racine", () => {
  const base = { subdomain: "demo-b", protocol: "https:" as const, dev: false };
  // T6b : domaine racine à plusieurs niveaux (hub.bressia.fr).
  assert.equal(
    orgUrl({ ...base, subdomain: "demo-a", rootDomain: "hub.bressia.fr", host: "demo-a.hub.bressia.fr", path: "/connexion" }),
    "https://demo-a.hub.bressia.fr/connexion",
  );
  assert.equal(
    orgUrl({ ...base, subdomain: "demo-a", rootDomain: "hub.bressia.fr", host: "demo-b.hub.bressia.fr", path: "/rejoindre", params: { code: "ABCD-2345" } }),
    "https://demo-a.hub.bressia.fr/rejoindre?code=ABCD-2345",
  );
  assert.equal(
    orgUrl({ ...base, rootDomain: "hub.example", host: "demo-b.hub.example", path: "/rejoindre", params: { code: "DEMB-2345" } }),
    "https://demo-b.hub.example/rejoindre?code=DEMB-2345",
  );
  assert.equal(
    orgUrl({ ...base, protocol: "http:", rootDomain: "localhost:3000", host: "demo-b.localhost:3000", dev: true, path: "/rejoindre", params: { code: "DEMB-2345" } }),
    "http://demo-b.localhost:3000/rejoindre?code=DEMB-2345",
  );
  assert.equal(
    orgUrl({ ...base, rootDomain: "hub.example", host: "hub-git-x.vercel.app", dev: true, path: "/rejoindre", params: { code: "DEMB-2345" } }),
    "https://hub-git-x.vercel.app/rejoindre?cse=demo-b&code=DEMB-2345",
  );
  assert.equal(orgUrl({ ...base, rootDomain: "hub.example", host: "hub.vercel.app", path: "/connexion" }), "https://demo-b.hub.example/connexion");
  assert.equal(orgLoginUrl({ ...base, rootDomain: "hub.example", host: "demo-b.hub.example" }), "https://demo-b.hub.example/connexion");
});

test("espace admin : seul un admin du CSE de l'adresse", () => {
  const m = (role: "admin" | "member", subdomain: string) => ({
    user_id: "u",
    org_id: "o",
    role,
    display_name: "X",
    org: { name: "CSE", subdomain },
  });
  const cas = (membership: ReturnType<typeof m> | null, userId: string | null = "u") =>
    estAdminDuCse(classifySession({ userId, membership, tenantSubdomain: "demo-a" }));
  assert.equal(cas(m("admin", "demo-a")), true);
  assert.equal(cas(m("member", "demo-a")), false, "membre");
  assert.equal(cas(m("admin", "demo-b")), false, "admin d'un autre CSE");
  assert.equal(cas(null), false, "compte sans CSE");
  assert.equal(cas(null, null), false, "visiteur");
  assert.equal(estAdminDuCse(null), false);
});

test("garde : le layout, chaque page et chaque action de /admin la vérifient", () => {
  const fichiers = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? fichiers(join(dir, f)) : [join(dir, f)]));
  const admin = fichiers(join("src", "app", "admin"));
  const layout = readFileSync(join("src", "app", "admin", "layout.tsx"), "utf8");
  assert.match(layout, /await exigerAdmin\(\)/);
  assert.ok(!/export (const|async function) (metadata|generateMetadata)/.test(layout), "pas de métadonnées avant la garde");
  const pages = admin.filter((f) => /page\.tsx$/.test(f));
  assert.ok(pages.length > 0);
  for (const p of pages) {
    const t = readFileSync(p, "utf8");
    assert.match(t, /await exigerAdmin\(\)/, p);
    assert.ok(!/export (const|async function) (metadata|generateMetadata)/.test(t), `${p} : pas de métadonnées`);
  }
  const actions = admin.filter((f) => /actions\.ts$/.test(f));
  for (const a of actions) {
    const t = readFileSync(a, "utf8");
    assert.match(t, /^"use server";/, a);
    const exportees = [...t.matchAll(/^export async function (\w+)\([^)]*\)[^{]*\{\n([^\n]*)\n([^\n]*)/gm)];
    assert.ok(exportees.length > 0, a);
    for (const [, nom, l1, l2] of exportees) {
      assert.match(l1, /const session = await getAdminSession\(\);/, `${a} : ${nom}`);
      assert.match(l2, /if \(!session\) return/, `${a} : ${nom}`);
    }
  }
  // Aucun autre fichier de /admin (route, API) n'échappe à ces règles.
  assert.deepEqual(admin.filter((f) => !/(layout|page)\.tsx$|actions\.ts$/.test(f)), []);
});
