// Contrôle lancé au début de chaque build (Vercel compris), sur le modèle de
// check-site-access.mjs de Kollex : en PRODUCTION Vercel, l'adhésion (T5b) a besoin
//   • de SUPABASE_SECRET_KEY (src/lib/supabase/admin.ts : can_join, essais, création de compte) ;
//   • de JOIN_ATTEMPT_SECRET (empreinte des IP), 32 caractères minimum.
// Sans elles, plus aucun e-mail de connexion ne partirait : le build échoue, et le
// déploiement précédent reste en ligne. Hors production : simple avertissement
// (sans la clé, l'étape 1 de /connexion n'envoie rien et l'écrit au journal du serveur).
const MIN = 32;
const prod = process.env.VERCEL_ENV === "production";
const secretKey = (process.env.SUPABASE_SECRET_KEY ?? "").trim();
const joinSecret = (process.env.JOIN_ATTEMPT_SECRET ?? "").trim();

const problems = [];
if (!secretKey) problems.push("SUPABASE_SECRET_KEY est absente.");
if (!joinSecret) problems.push("JOIN_ATTEMPT_SECRET est absente.");
else if (joinSecret.length < MIN) problems.push(`JOIN_ATTEMPT_SECRET est trop courte (${joinSecret.length} caractères, ${MIN} minimum).`);

if (problems.length && prod) {
  console.error("\n⛔ Secrets du serveur (production) : ÉCHEC");
  for (const p of problems) console.error(`   • ${p}`);
  console.error(
    "   Ajoutez-les dans Vercel → Settings → Environment Variables (Production), puis relancez le déploiement." +
      "\n   Générer JOIN_ATTEMPT_SECRET : node -e \"console.log(require('crypto').randomBytes(32).toString('base64url'))\"\n",
  );
  process.exit(1);
}
if (problems.length) {
  // En local, .env.local n'est pas lu ici (Next.js le lit au démarrage) : avertissement normal.
  console.warn(
    `⚠️  Secrets du serveur (hors production, contrôle informatif) : ${problems.join(" ")}` +
      " Si elles manquent aussi au démarrage (.env.local, Vercel), l'étape 1 de /connexion n'enverra aucun e-mail.",
  );
} else {
  console.log("✅ Secrets du serveur : SUPABASE_SECRET_KEY et JOIN_ATTEMPT_SECRET présentes.");
}
