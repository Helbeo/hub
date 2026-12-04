// Contrôle lancé au début de chaque build (Vercel compris), sur le modèle de
// check-site-access.mjs de Kollex. En PRODUCTION Vercel, le build échoue si une
// variable manque ou est mal formée (scripts/lib/production-env.mjs) :
//   • SUPABASE_SECRET_KEY et JOIN_ATTEMPT_SECRET (T5b) : sans elles, plus aucun
//     e-mail de connexion ne partirait ;
//   • ROOT_DOMAIN, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
//     SUPABASE_ENV (T6b) : sans elles, le site serait « CSE introuvable » partout.
// Le déploiement précédent reste alors en ligne. Hors production : simple
// avertissement (en local, .env.local n'est lu que par Next.js au démarrage).
import { problemesProduction } from "./lib/production-env.mjs";

const prod = process.env.VERCEL_ENV === "production";
const problems = problemesProduction(process.env);

if (problems.length && prod) {
  console.error("\n⛔ Variables de production : ÉCHEC");
  for (const p of problems) console.error(`   • ${p}`);
  console.error(
    "   Corrigez-les dans Vercel → Settings → Environment Variables (Production), puis relancez le déploiement" +
      " (Deployments → ⋯ → Redeploy). Voir docs/vercel-setup.md." +
      "\n   Générer JOIN_ATTEMPT_SECRET : node -e \"console.log(require('crypto').randomBytes(32).toString('base64url'))\"\n",
  );
  process.exit(1);
}
if (problems.length) {
  console.warn(
    `⚠️  Variables de production (hors production, contrôle informatif) : ${problems.join(" ")}` +
      " Si les secrets manquent aussi au démarrage (.env.local, Vercel), l'étape 1 de /connexion n'enverra aucun e-mail.",
  );
} else {
  console.log("✅ Variables de production : présentes et bien formées.");
}
