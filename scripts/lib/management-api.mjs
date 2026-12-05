// Appel de l'API d'administration Supabase (https://api.supabase.com) : une requête
// SQL ou un réglage du projet donné. Partagé par les scripts *:dev.
//
// Jeton : SUPABASE_ACCESS_TOKEN (jeton personnel Supabase ; lu dans .env.local s'il y est).
// Dans un environnement où un proxy authentifie déjà les appels à api.supabase.com
// (environnement de travail de Claude), SUPABASE_API_VIA_PROXY=1 remplace le jeton.

/**
 * Fonction d'appel à l'API d'administration pour ce projet : api(méthode, chemin, corps).
 * Le chemin est relatif à /v1/projects/{ref} (ex. "/config/auth"). Arrête le script si
 * aucun jeton n'est disponible.
 */
export function managementRequest(ref) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  const viaProxy = process.env.SUPABASE_API_VIA_PROXY === "1";
  if (!token && !viaProxy) {
    console.error("⛔ SUPABASE_ACCESS_TOKEN manquant (jeton personnel Supabase).");
    process.exit(1);
  }
  return async function api(method, path, body) {
    const res = await fetch(`https://api.supabase.com/v1/projects/${ref}${path}`, {
      method,
      headers: { ...(viaProxy ? {} : { Authorization: `Bearer ${token}` }), "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const texte = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status} : ${texte}`);
    return texte ? JSON.parse(texte) : null;
  };
}

/** Fonction de requête SQL pour ce projet ; arrête le script si aucun jeton n'est disponible. */
export function managementQuery(ref) {
  const api = managementRequest(ref);
  return (sql, readOnly = false) => api("POST", "/database/query", { query: sql, read_only: readOnly });
}
