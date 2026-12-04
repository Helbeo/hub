// Appel de l'API d'administration Supabase (https://api.supabase.com) : une requête
// SQL sur le projet donné. Partagé par push-migrations-dev et set-module-dev.
//
// Jeton : SUPABASE_ACCESS_TOKEN (jeton personnel Supabase ; lu dans .env.local s'il y est).
// Dans un environnement où un proxy authentifie déjà les appels à api.supabase.com
// (environnement de travail de Claude), SUPABASE_API_VIA_PROXY=1 remplace le jeton.

/** Fonction de requête pour ce projet ; arrête le script si aucun jeton n'est disponible. */
export function managementQuery(ref) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  const viaProxy = process.env.SUPABASE_API_VIA_PROXY === "1";
  if (!token && !viaProxy) {
    console.error("⛔ SUPABASE_ACCESS_TOKEN manquant (jeton personnel Supabase).");
    process.exit(1);
  }
  return async function query(sql, readOnly = false) {
    const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
      method: "POST",
      headers: { ...(viaProxy ? {} : { Authorization: `Bearer ${token}` }), "Content-Type": "application/json" },
      body: JSON.stringify({ query: sql, read_only: readOnly }),
    });
    const body = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status} : ${body}`);
    return JSON.parse(body);
  };
}
