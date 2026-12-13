// Création du CSE côté Kollex depuis « Nouveau client » (décision du 09/12/2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { demandeKollex, messageSuppressionKollex, nomAfficheKollex, urlKollexValide } from "../../src/lib/kollex-regles.ts";

test("demande valide : normalisée, domaines sans doublon", () => {
  assert.deepEqual(
    demandeKollex({ sousDomaine: " Acme ", nom: " CSE Acme ", emailAdmin: "Marie@Acme.TEST", domaines: ["acme.fr", "Acme.fr", "acme-group.com"] }),
    { sousDomaine: "acme", nom: "CSE Acme", emailAdmin: "marie@acme.test", domaines: ["acme.fr", "acme-group.com"] },
  );
  assert.deepEqual(demandeKollex({ sousDomaine: "acme", nom: "X", emailAdmin: "a@b.fr", domaines: "acme.fr,,b.fr" })?.domaines, ["acme.fr", "b.fr"]);
});

test("demande refusée", () => {
  assert.equal(demandeKollex({ sousDomaine: "ab", nom: "X", emailAdmin: "a@b.fr", domaines: [] }), null);
  assert.equal(demandeKollex({ sousDomaine: "acme", nom: " ", emailAdmin: "a@b.fr", domaines: [] }), null);
  assert.equal(demandeKollex({ sousDomaine: "acme", nom: "X", emailAdmin: "pas-une-adresse", domaines: [] }), null);
  assert.equal(demandeKollex({ sousDomaine: "acme", nom: "X", emailAdmin: "a@b.fr", domaines: ["pas un domaine"] }), null);
});

test("nom affiché tiré de l'adresse (comme Kollex)", () => {
  assert.equal(nomAfficheKollex("jean-luc_martin@x.test"), "Jean Luc Martin");
  assert.equal(nomAfficheKollex("élodie@x.test"), "Élodie");
  assert.equal(nomAfficheKollex("..@x.test"), "Admin");
});

test("adresse de Kollex : projet Supabase ou base locale, jamais la base du HUB", () => {
  assert.equal(urlKollexValide("https://abcd.supabase.co", "https://hub.supabase.co"), true);
  assert.equal(urlKollexValide("https://abcd.supabase.co/", "https://abcd.supabase.co"), false);
  assert.equal(urlKollexValide("http://127.0.0.1:54331", "http://127.0.0.1:54321"), true);
  assert.equal(urlKollexValide("https://exemple.fr", undefined), false);
  assert.equal(urlKollexValide("http://abcd.supabase.co", undefined), false);
});

test("clé de Kollex : seul src/lib/supabase/kollex.ts la lit (server-only), deux fonctions, importé par le serveur seul", () => {
  const fichiers = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? fichiers(join(dir, f)) : [join(dir, f)]));
  const kollex = join("src", "lib", "supabase", "kollex.ts");
  assert.deepEqual(fichiers("src").filter((f) => /KOLLEX_SECRET_KEY/.test(readFileSync(f, "utf8"))), [kollex]);
  const texte = readFileSync(kollex, "utf8");
  assert.match(texte, /^import "server-only";$/m);
  assert.ok(!/SUPABASE_SECRET_KEY/.test(texte), "jamais la clé du HUB");
  assert.deepEqual([...texte.matchAll(/^export (?:async )?function (\w+)/gm)].map((m) => m[1]), ["kollexConfigure", "creerCseKollex", "supprimerCseKollex"]);
  // Aucun appel de fonction SQL. Suppressions : seulement dans supprimerCseKollex (le CSE par id ET
  // sous-domaine, les comptes de ses membres, ses images), jamais dans la création.
  assert.ok(!/\.rpc\(|updateUserById/.test(texte));
  const creation = texte.slice(texte.indexOf("export async function creerCseKollex"), texte.indexOf("export async function supprimerCseKollex"));
  assert.ok(!/\.delete\(|deleteUser|\.remove\(/.test(creation));
  const suppression = texte.slice(texte.indexOf("export async function supprimerCseKollex"));
  assert.deepEqual([...suppression.matchAll(/\.from\("(\w+)"\)\.delete\(\)([^;]*);/g)].map((m) => [m[1], m[2]]), [["organizations", '.eq("id", orgId).eq("subdomain", sousDomaine)']]);
  assert.match(suppression, /if \(proteges\.has\(m\.id as string\)\) continue;/);
  // Compte créé confirmé, sans mot de passe.
  assert.match(texte, /createUser\(\{ email: d\.emailAdmin, email_confirm: true, app_metadata: \{ created_by: "hub_create_client" \} \}\)/);
  assert.ok(!/password/.test(texte.replace(/^\s*(\/\/|\*).*$/gm, "")));
  const importeurs = fichiers("src").filter((f) => f !== kollex && readFileSync(f, "utf8").includes("@/lib/supabase/kollex"));
  assert.deepEqual(importeurs.sort(), [
    join("src", "app", "plateforme", "(espace)", "nouveau", "page.tsx"),
    join("src", "app", "plateforme", "(espace)", "page.tsx"),
    join("src", "app", "plateforme", "actions.ts"),
  ].sort());
  assert.match(readFileSync(join("src", "app", "plateforme", "actions.ts"), "utf8"), /^"use server";/);
});

test("message de suppression côté Kollex", () => {
  assert.equal(messageSuppressionKollex({ statut: "supprime", comptes: 3 }, "acme"), " Kollex : CSE acme supprimé, avec 3 comptes.");
  assert.equal(messageSuppressionKollex({ statut: "supprime", comptes: 1 }, "acme"), " Kollex : CSE acme supprimé, avec 1 compte.");
  assert.equal(messageSuppressionKollex({ statut: "absent" }, "acme"), " Kollex : aucun CSE à ce sous-domaine.");
  assert.match(messageSuppressionKollex({ statut: "erreur" }, "acme"), /à supprimer à part/);
  assert.equal(messageSuppressionKollex({ statut: "non_configure" }, "acme"), "");
  assert.match(messageSuppressionKollex({ statut: "non_relie" }, "acme"), /rien n.a été supprimé côté Kollex/);
});
