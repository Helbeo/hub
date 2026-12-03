// db:push:dev n'envoie que les migrations versionnées : jamais seed.sql.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { selectMigrationFiles } from "../../scripts/lib/migrations.mjs";

test("seed.sql et les fichiers non numérotés ne sont jamais sélectionnés", () => {
  const files = selectMigrationFiles([
    "seed.sql",
    "20261203000002_platform_identity.sql",
    "20261203000001_platform_schema.sql",
    "README.md",
    "brouillon.sql",
    "20261203000003_org_public.sql.bak",
    "_20261203000004_x.sql",
    "20261203000005-tiret.sql",
  ]);
  assert.deepEqual(files, ["20261203000001_platform_schema.sql", "20261203000002_platform_identity.sql"]);
});

test("le dossier des migrations du dépôt : que des migrations numérotées, pas de seed", () => {
  const all = readdirSync("supabase/migrations");
  const selected = selectMigrationFiles(all);
  assert.ok(selected.length >= 3);
  assert.deepEqual(selected, [...all].sort(), "tout fichier du dossier doit être une migration numérotée");
  assert.ok(!selected.some((f) => f.includes("seed")));
});
