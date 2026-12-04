// Variables exigées par un déploiement de PRODUCTION Vercel (T5b, T6b). Fonction pure,
// testée seule (tests/unit/production-env.test.ts) ; appelée par check-server-secrets.mjs
// au début de chaque build.

const MIN_SECRET = 32;

/** Liste des problèmes (vide si tout va bien). */
export function problemesProduction(env) {
  const v = (k) => (env[k] ?? "").trim();
  const p = [];

  // Secrets du serveur (T5b) : adhésion et limitation des essais.
  if (!v("SUPABASE_SECRET_KEY")) p.push("SUPABASE_SECRET_KEY est absente.");
  else if (!v("SUPABASE_SECRET_KEY").startsWith("sb_secret_")) p.push("SUPABASE_SECRET_KEY ne commence pas par « sb_secret_ ».");
  if (!v("JOIN_ATTEMPT_SECRET")) p.push("JOIN_ATTEMPT_SECRET est absente.");
  else if (v("JOIN_ATTEMPT_SECRET").length < MIN_SECRET) {
    p.push(`JOIN_ATTEMPT_SECRET est trop courte (${v("JOIN_ATTEMPT_SECRET").length} caractères, ${MIN_SECRET} minimum).`);
  }

  // Configuration publique (T6b) : sans elle, tout serait « CSE introuvable » ou hors service.
  const root = v("ROOT_DOMAIN");
  if (!root) p.push("ROOT_DOMAIN est absente (ex. hub.bressia.fr).");
  else if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(root)) {
    p.push(`ROOT_DOMAIN (« ${root} ») doit être un nom de domaine seul, en minuscules, sans https://, sans port ni barre oblique (ex. hub.bressia.fr).`);
  }
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(v("NEXT_PUBLIC_SUPABASE_URL"))) {
    p.push("NEXT_PUBLIC_SUPABASE_URL doit être l'adresse du projet, de la forme https://xxxx.supabase.co (sans barre oblique finale).");
  }
  if (!v("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY").startsWith("sb_publishable_")) {
    p.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY doit être la clé publique « sb_publishable_… ».");
  }
  if (!["dev", "prod"].includes(v("SUPABASE_ENV"))) p.push("SUPABASE_ENV doit valoir « dev » (hub-dev) ou « prod ».");
  return p;
}
