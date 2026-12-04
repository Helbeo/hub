// Arguments et requête de « npm run demo:dev -- --admin-email <adresse> » (T6b).
// L'adresse n'arrive qu'à l'exécution : elle n'est écrite dans aucun fichier.
import { readFileSync } from "node:fs";

export const USAGE = "Usage : npm run demo:dev -- --admin-email <adresse>";
export const SQL_PATH = new URL("../../supabase/tests/fixtures/demo-dev.psql", import.meta.url);
const PLACEHOLDER = ":'admin_email'";

/** { ok: true, email } ou { ok: false, erreur }. Seule option acceptée : --admin-email. */
export function parseDemoArgs(args) {
  let email;
  if (args.length === 2 && args[0] === "--admin-email") email = args[1];
  else if (args.length === 1 && args[0].startsWith("--admin-email=")) email = args[0].slice("--admin-email=".length);
  else return { ok: false, erreur: USAGE };
  email = String(email).trim().toLowerCase();
  // Format simple et sûr : aucun espace, guillemet, barre oblique inverse ni point-virgule.
  if (email.length > 254 || !/^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(email)) {
    return { ok: false, erreur: "Adresse e-mail invalide." };
  }
  return { ok: true, email };
}

/** Littéral SQL : apostrophes doublées (l'adresse est déjà validée, ceinture et bretelles). */
export function sqlLiteral(s) {
  return `'${String(s).replaceAll("'", "''")}'`;
}

/** Texte SQL du jeu de démo, avec l'adresse à la place de :'admin_email' (une seule occurrence). */
export function demoSql(email, sql = readFileSync(SQL_PATH, "utf8")) {
  const n = sql.split(PLACEHOLDER).length - 1;
  if (n !== 1) throw new Error(`demo-dev.psql doit contenir ${PLACEHOLDER} exactement une fois (trouvé ${n}).`);
  return sql.replace(PLACEHOLDER, () => sqlLiteral(email));
}
