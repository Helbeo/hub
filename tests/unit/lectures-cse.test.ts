// Règle de CLAUDE.md (T6b) : toute lecture applicative filtre explicitement sur l'org_id
// du CSE résolu, même si la RLS le ferait déjà — un super-admin voit tous les CSE par la
// RLS. Ce test lit chaque requête `.from("…")` de src/ et exige le filtre.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const fichiers = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? fichiers(join(dir, f)) : [join(dir, f)]));

/**
 * Seules exceptions, nommées : lecture d'identité qui CHERCHE le CSE du compte (par user_id) ;
 * catalogue des compétitions PRONOS (P5a), commun à tous les CSE (pas d'org_id) ; calendrier
 * des matchs (P6) : catalogue (compétitions, matchs, équipes), sans org_id ; super-admins
 * (migration 22, src/lib/super-admin.ts) : statut du compte (par user_id) et catalogue des
 * modules, commun à tous les clients ; base de KOLLEX (src/lib/supabase/kollex.ts, décision du
 * 09/12/2026) : autre projet Supabase, sans session du HUB, création du CSE d'un nouveau client
 * par la clé secrète de Kollex (chaque requête y vise le sous-domaine, le CSE ou le compte créés) ;
 * module Kollex (K4a) : barème des raretés, commun à tous les CSE (pas d'org_id) ; (K4b) badges de
 * la plateforme (org_id vide, communs à tous les CSE ; ceux du CSE sont lus à part, filtrés) ; (K5a)
 * catalogue commun des cartes publiées (org_id vide) et minimum par rareté, pour l'admin ; (K5b)
 * noms des cartes et badges cités au journal du jeu (catalogue ou plateforme sans org_id, ou du CSE).
 */
const EXCEPTIONS = [
  `${join("src", "lib", "kollex", "admin.ts")} : cards`,
  `${join("src", "lib", "kollex", "admin.ts")} : rarities`,
  `${join("src", "lib", "kollex", "admin.ts")} : cards`,
  `${join("src", "lib", "kollex", "admin.ts")} : badges`,
  `${join("src", "lib", "kollex", "game-data.ts")} : rarities`,
  `${join("src", "lib", "kollex", "game-data.ts")} : badges`,
  `${join("src", "lib", "pronos-admin.ts")} : competitions`,
  `${join("src", "lib", "pronos-editeur.ts")} : competitions`,
  `${join("src", "lib", "pronos-editeur.ts")} : matches`,
  `${join("src", "lib", "pronos-editeur.ts")} : matches`,
  `${join("src", "lib", "pronos-editeur.ts")} : teams`,
  `${join("src", "lib", "session.ts")} : memberships`,
  `${join("src", "lib", "supabase", "kollex.ts")} : organizations`,
  `${join("src", "lib", "supabase", "kollex.ts")} : profiles`,
  `${join("src", "lib", "supabase", "kollex.ts")} : organizations`,
  `${join("src", "lib", "supabase", "kollex.ts")} : sets`,
  `${join("src", "lib", "supabase", "kollex.ts")} : sets`,
  `${join("src", "lib", "supabase", "kollex.ts")} : profiles`,
  `${join("src", "lib", "supabase", "kollex.ts")} : profiles`,
  `${join("src", "lib", "supabase", "kollex.ts")} : organizations`,
  `${join("src", "lib", "supabase", "kollex.ts")} : profiles`,
  `${join("src", "lib", "supabase", "kollex.ts")} : platform_admins`,
  `${join("src", "lib", "supabase", "kollex.ts")} : organizations`,
  `${join("src", "lib", "super-admin.ts")} : platform_admins`,
  `${join("src", "lib", "super-admin.ts")} : modules`,
];

/** Chaque requête : fichier, table, texte de la chaîne jusqu'à sa fin (returns, single, ou fin d'instruction). */
export function requetes(source: string, fichier: string) {
  return [...source.matchAll(/\.from\("(\w+)"\)/g)].map((m) => {
    const reste = source.slice(m.index);
    const fins = [".returns<", ".maybeSingle", ".single(", ";"].map((f) => reste.indexOf(f)).filter((i) => i > 0);
    return { cle: `${fichier} : ${m[1]}`, table: m[1], chaine: reste.slice(0, Math.min(...fins)) };
  });
}

const FILTRE = /\.eq\("org_id", session\.membership\.org_id\)/;
const FILTRE_CSE = /\.eq\("id", session\.membership\.org_id\)/;

test("chaque lecture filtre sur l'org_id du CSE de la session (exceptions nommées)", () => {
  const toutes = fichiers("src").filter((f) => /\.tsx?$/.test(f)).flatMap((f) => requetes(readFileSync(f, "utf8"), f));
  assert.ok(toutes.length >= 6, "les lectures sont bien trouvées");
  const sansFiltre = toutes
    .filter((r) => !(r.table === "organizations" ? FILTRE_CSE : FILTRE).test(r.chaine))
    .map((r) => r.cle);
  assert.deepEqual(sansFiltre, EXCEPTIONS);
});

test("le contrôle repère une lecture sans filtre", () => {
  const source = `const a = await supabase.from("invitations").select("id").order("created_at");
const b = await supabase.from("invitations").select("id").eq("org_id", session.membership.org_id).returns<X[]>();`;
  const r = requetes(source, "essai.ts");
  assert.equal(r.length, 2);
  assert.equal(FILTRE.test(r[0].chaine), false);
  assert.equal(FILTRE.test(r[1].chaine), true);
});
