// Fichiers envoyés sur hub-dev par « npm run db:push:dev » (scripts/push-migrations-dev.mjs).
// Seules les migrations versionnées « <numéro>_<nom>.sql » sont retenues : jamais
// seed.sql (jeu de démonstration local et CI), ni un autre fichier.
// Testé par tests/unit/migrations.test.ts.

/** Migrations à envoyer, triées, parmi les noms de fichiers d'un dossier. */
export function selectMigrationFiles(names) {
  return names.filter((f) => /^\d+_[a-z0-9_]+\.sql$/i.test(f)).sort();
}
