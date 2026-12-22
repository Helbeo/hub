// Clients (migration 22) : mots des écrans selon le type, formulaire « Nouveau client »,
// message au premier admin, et garde de l'espace de la plateforme (admin.<domaine>) sur chaque page et action.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  lireDomaines,
  majuscule,
  messageBienvenueAdmin,
  motsClient,
  parametresClient,
  suggestionSousDomaine,
  typeClient,
} from "../../src/lib/clients-regles.ts";
import { TEXTES_ADHESION, textesAdhesion } from "../../src/lib/adhesion.ts";

test("type : societe ou cse (toute autre valeur → cse)", () => {
  assert.equal(typeClient("societe"), "societe");
  assert.equal(typeClient("cse"), "cse");
  assert.equal(typeClient(undefined), "cse");
  assert.equal(typeClient("asso"), "cse");
});

test("mots : « CSE » pour un CSE, « entreprise » pour une société", () => {
  assert.equal(`Contactez ${motsClient("cse").votre}.`, "Contactez votre CSE.");
  assert.equal(`Contactez ${motsClient("societe").votre}.`, "Contactez votre entreprise.");
  assert.equal(`Ce compte n'a pas accès à ${motsClient("cse").ce}.`, "Ce compte n'a pas accès à ce CSE.");
  assert.equal(`Ce compte n'a pas accès à ${motsClient("societe").ce}.`, "Ce compte n'a pas accès à cette entreprise.");
  assert.equal(`Message ${motsClient("societe").du}`, "Message de l'entreprise");
  assert.equal(majuscule(motsClient("societe").votre), "Votre entreprise");
});

test("textes d'adhésion : inchangés pour un CSE, « entreprise » pour une société", () => {
  assert.deepEqual(textesAdhesion(motsClient("cse")), TEXTES_ADHESION);
  assert.equal(TEXTES_ADHESION["adhesion-refusee"], "Votre adresse ne permet pas de rejoindre ce CSE. Demandez un code d'invitation à votre CSE.");
  const s = textesAdhesion(motsClient("societe"));
  assert.equal(s["adhesion-refusee"], "Votre adresse ne permet pas de rejoindre cette entreprise. Demandez un code d'invitation à votre entreprise.");
  for (const t of Object.values(s)) assert.ok(!/CSE/.test(t), t);
});

test("sous-domaine proposé d'après le nom", () => {
  assert.equal(suggestionSousDomaine("CSE Acme Énergie"), "acme-energie");
  assert.equal(suggestionSousDomaine("  L'Atelier & Cie  "), "l-atelier-cie");
  assert.equal(suggestionSousDomaine("x".repeat(50)), "x".repeat(40));
});

test("domaines : séparés par virgules ou espaces, sans @ ni doublon", () => {
  assert.deepEqual(lireDomaines(" @Acme.fr, acme.fr\nacme-group.com ;"), ["acme-group.com", "acme.fr"]);
  assert.deepEqual(lireDomaines(""), []);
});

function formulaire(valeurs: Record<string, string | string[]>) {
  return parametresClient(
    (n) => (Array.isArray(valeurs[n]) ? (valeurs[n] as string[])[0] : valeurs[n]) ?? null,
    (n) => (Array.isArray(valeurs[n]) ? (valeurs[n] as string[]) : valeurs[n] ? [valeurs[n]] : []),
  );
}

const BON = {
  type: "societe",
  nom: " Acme ",
  sous_domaine: "Acme",
  couleur: "#2563EB",
  domaines: "acme.fr",
  modules: ["pronos", "jargo", "pronos"],
  email_admin: " Boss@Exemple.test ",
};

test("formulaire : valeurs normalisées pour create_client", () => {
  assert.deepEqual(formulaire(BON), {
    ok: true,
    valeur: {
      p_kind: "societe",
      p_name: "Acme",
      p_subdomain: "acme",
      p_color: "#2563eb",
      p_email_domains: ["acme.fr"],
      p_modules: ["jargo", "pronos"],
      p_admin_email: "boss@exemple.test",
    },
  });
});

test("formulaire : refus lisibles", () => {
  const erreur = (v: Record<string, string | string[]>) => {
    const r = formulaire({ ...BON, ...v });
    return r.ok ? null : r.erreur;
  };
  assert.match(erreur({ type: "asso" }) ?? "", /type de client/);
  assert.match(erreur({ nom: "  " }) ?? "", /Nom invalide/);
  assert.match(erreur({ sous_domaine: "-acme" }) ?? "", /Sous-domaine invalide/);
  assert.match(erreur({ sous_domaine: "a--b" }) ?? "", /Sous-domaine invalide/);
  assert.match(erreur({ sous_domaine: "ab" }) ?? "", /Sous-domaine invalide/);
  assert.match(erreur({ couleur: "bleu" }) ?? "", /Couleur invalide/);
  assert.equal(erreur({ domaines: "pas un domaine" }), "Domaine e-mail invalide : domaine.");
  assert.match(erreur({ email_admin: "boss" }) ?? "", /Adresse e-mail du premier admin invalide/);
  assert.equal(erreur({ domaines: "" }), null, "domaines facultatifs");
  assert.equal(erreur({ modules: [] }), null, "modules facultatifs");
});

test("message au premier admin : lien, adresse, échéance", () => {
  const m = messageBienvenueAdmin({ nom: "Acme", lien: "https://acme.exemple.test/connexion", email: "boss@exemple.test", expireLe: "7 janvier 2027" });
  assert.match(m, /L'espace Acme est ouvert/);
  assert.match(m, /https:\/\/acme\.exemple\.test\/connexion/);
  assert.match(m, /boss@exemple\.test/);
  assert.match(m, /7 janvier 2027/);
  assert.ok(!/\btu\b|\bton\b|\bta\b/i.test(m), "vouvoiement");
});

test("espace de la plateforme : chaque page et chaque action est gardée", () => {
  const fichiers = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? fichiers(join(dir, f)) : [join(dir, f)]));
  const racine = join("src", "app", "plateforme");
  const tous = fichiers(racine);
  const lire = (f: string) => readFileSync(f, "utf8");
  const sansMeta = (t: string) => !/export (const|async function) (metadata|generateMetadata)/.test(t);

  // Espace réservé (Clients, Nouveau client, Calendrier PRONOS) : super-admin exigé, sur admin.<domaine>.
  const espace = join(racine, "(espace)");
  const layout = lire(join(espace, "layout.tsx"));
  assert.match(layout, /await exigerSuperAdmin\(\)/);
  assert.ok(sansMeta(layout), "pas de métadonnées avant la garde");
  const pagesEspace = tous.filter((f) => f.startsWith(espace) && /page\.tsx$/.test(f));
  assert.ok(pagesEspace.length >= 4);
  for (const p of pagesEspace) {
    assert.match(lire(p), /await exigerSuperAdmin\(\)/, p);
    assert.ok(sansMeta(lire(p)), `${p} : pas de métadonnées`);
  }
  // Connexion et lien de l'e-mail : seulement sur admin.<domaine>.
  const pagesConnexion = tous.filter((f) => !f.startsWith(espace) && /page\.tsx$/.test(f));
  assert.deepEqual(pagesConnexion.map((f) => f.slice(racine.length + 1)).sort(), [join("auth", "confirmer", "page.tsx"), join("connexion", "page.tsx")].sort());
  for (const p of pagesConnexion) assert.match(lire(p), /await exigerPlateforme\(\)/, p);

  // Actions (appelables depuis n'importe quel hôte) : garde en première ligne.
  const gardes: Record<string, RegExp> = {
    [join(espace, "pronos", "actions.ts")]: /if \(!\(await getSuperAdminSession\(\)\)\) return/,
    [join(racine, "actions.ts")]: /if \(!\(await getSuperAdminSession\(\)\)\) return/,
    [join(racine, "connexion", "actions.ts")]: /if \(!\(await surPlateforme\(\)\)\) redirect\("\/"\);/,
  };
  const actions = tous.filter((f) => /actions\.ts$/.test(f));
  assert.deepEqual(actions.sort(), Object.keys(gardes).sort());
  for (const a of actions) {
    const t = lire(a);
    assert.match(t, /^"use server";/, a);
    const exportees = [...t.matchAll(/^export async function (\w+)\([^)]*\)[^{]*\{\n([^\n]*)/gm)];
    assert.ok(exportees.length >= 2, a);
    for (const [, nom, l1] of exportees) assert.match(l1, gardes[a], `${a} : ${nom}`);
  }
  assert.deepEqual(tous.filter((f) => !/(layout|page)\.tsx$|actions\.ts$/.test(f)), []);
});
