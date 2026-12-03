// Variables Supabase PUBLIQUES uniquement (URL + clé publique « publishable »).
// L'application n'utilise jamais la clé secrète : seuls les scripts super-admin
// (dossier scripts/) s'en servent. Contrôlé à chaque build (scripts/check-client-bundle.mjs).

export function isSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

export function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      "Variables Supabase manquantes : renseignez NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (voir .env.example).",
    );
  }

  return { url, publishableKey };
}
