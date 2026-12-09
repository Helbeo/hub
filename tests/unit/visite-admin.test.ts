// Visite guidée de l'administration (migration 24) : étapes et règle de démarrage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { motsClient } from "../../src/lib/clients-regles.ts";
import { CIBLE_ADMINISTRATION, CIBLE_RELANCE, VISITE_FINIE, etapeAffichee, etapesVisite } from "../../src/lib/visite-admin-regles.ts";

const cse = motsClient("cse");

test("étapes : accueil, puis chaque menu de l'administration sur sa page ; PRONOS si actif", () => {
  const sans = etapesVisite({ mots: cse, pronos: false });
  assert.deepEqual(sans.map((e) => e.id), ["bienvenue", "invitations", "membres", "message", "evenements", "fin"]);
  assert.deepEqual(
    etapesVisite({ mots: cse, pronos: true }).map((e) => e.id),
    ["bienvenue", "invitations", "membres", "message", "evenements", "pronos", "fin"],
  );
  assert.equal(sans[0]!.page, "/");
  assert.equal(sans[0]!.cible, CIBLE_ADMINISTRATION);
  assert.equal(sans.at(-1)!.cible, CIBLE_RELANCE);
  // Chaque menu est présenté sur sa propre page.
  for (const e of sans.filter((x) => x.page.startsWith("/admin/") && x.id !== "fin")) assert.equal(e.cible, e.page);
  assert.equal(new Set(sans.map((e) => e.id)).size, sans.length, "identifiants uniques");
});

test("étapes : mots du client (« entreprise » pour une société)", () => {
  const societe = etapesVisite({ mots: motsClient("societe"), pronos: false });
  assert.match(societe[0]!.texte, /de l'entreprise/);
  assert.ok(!societe.some((e) => / CSE\b/.test(e.texte)), "aucun « CSE » dans la visite d'une société");
  assert.match(etapesVisite({ mots: cse, pronos: false })[0]!.texte, /du CSE/);
});

test("chaque cible de menu existe dans la navigation de l'administration", () => {
  const layout = readFileSync("src/app/admin/layout.tsx", "utf8");
  for (const e of etapesVisite({ mots: cse, pronos: true }).filter((x) => x.cible?.startsWith("/"))) {
    assert.ok(layout.includes(`href: "${e.cible}"`), `lien ${e.cible} dans src/app/admin/layout.tsx`);
  }
  assert.ok(readFileSync("src/components/admin/cadre-admin.tsx", "utf8").includes("data-visite={l.href}"));
  assert.ok(readFileSync("src/components/accueil/ecran-hub.tsx", "utf8").includes("data-visite={CIBLE_ADMINISTRATION}"));
});

test("démarrage : une seule fois (base), reprise d'étape en étape, rien une fois finie", () => {
  const e = etapesVisite({ mots: cse, pronos: false });
  // Visite à faire, rien de gardé : première étape de la page.
  assert.equal(etapeAffichee(e, "/", null, true), 0);
  assert.equal(etapeAffichee(e, "/admin/membres", null, true), 2);
  assert.equal(etapeAffichee(e, "/admin/evenements", null, true), 4);
  assert.equal(etapeAffichee(e, "/admin/evenements/nouveau", null, true), null);
  // Visite déjà faite (base) : rien, sauf relance (étape gardée).
  assert.equal(etapeAffichee(e, "/", null, false), null);
  assert.equal(etapeAffichee(e, "/", "0", false), 0);
  // En cours : l'étape gardée, si elle est sur cette page.
  assert.equal(etapeAffichee(e, "/admin/invitations", "1", true), 1);
  assert.equal(etapeAffichee(e, "/admin/membres", "1", true), null);
  assert.equal(etapeAffichee(e, "/admin/evenements", "5", true), 5);
  // Finie ou passée dans l'onglet : rien, même si la base ne le sait pas encore.
  assert.equal(etapeAffichee(e, "/", VISITE_FINIE, true), null);
  // Valeur inattendue : rien.
  for (const v of ["99", "-1", "abc", ""]) assert.equal(etapeAffichee(e, "/", v, true), null, v);
});
