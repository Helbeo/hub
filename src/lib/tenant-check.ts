// Le CSE résolu existe-t-il ? Vérifié par le proxy AVANT la réponse : c'est le seul
// moyen d'obtenir un vrai statut 404 (avec cacheComponents, la page envoie son
// ossature avec un statut 200 avant de connaître le CSE).
//
// Trois réponses possibles :
//   • "exists"      : le CSE existe → la page est servie ;
//   • "unknown"     : il n'existe pas → 404 « CSE introuvable » ;
//   • "unavailable" : la base n'a pas répondu → 503 (on n'affirme jamais à tort
//                     qu'un CSE n'existe pas). Jamais mis en cache.
//
// Cache en mémoire de 60 s, résultats négatifs compris : un balayage de
// sous-domaines ne frappe pas la base à chaque requête. Taille bornée (les entrées
// les plus anciennes sont retirées) pour qu'un balayage ne remplisse pas la mémoire.
// Le cache est propre à chaque instance du serveur : c'est une économie, pas une
// garantie (un CSE créé ou supprimé est vu au plus 60 s plus tard).
//
// Ce fichier n'importe rien : la recherche est injectée (tests/unit/tenant-check.test.ts).

export type OrgStatus = "exists" | "unknown" | "unavailable";

/** Recherche du CSE : true s'il existe, false sinon ; lève une erreur si la base ne répond pas. */
export type OrgLookup = (subdomain: string) => Promise<boolean>;

export const ORG_CACHE_TTL_MS = 60_000;
export const ORG_CACHE_MAX_ENTRIES = 1_000;

type Entry = { exists: boolean; expiresAt: number };

export function createOrgChecker(
  lookup: OrgLookup,
  options: { ttlMs?: number; maxEntries?: number; now?: () => number } = {},
) {
  const ttlMs = options.ttlMs ?? ORG_CACHE_TTL_MS;
  const maxEntries = options.maxEntries ?? ORG_CACHE_MAX_ENTRIES;
  const now = options.now ?? Date.now;
  const cache = new Map<string, Entry>();

  return async function checkOrg(subdomain: string): Promise<OrgStatus> {
    const t = now();
    const hit = cache.get(subdomain);
    if (hit && hit.expiresAt > t) return hit.exists ? "exists" : "unknown";
    cache.delete(subdomain);

    let exists: boolean;
    try {
      exists = await lookup(subdomain);
    } catch {
      return "unavailable";
    }

    while (cache.size >= maxEntries) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
    cache.set(subdomain, { exists, expiresAt: t + ttlMs });
    return exists ? "exists" : "unknown";
  };
}

/**
 * Recherche par l'API Supabase (rôle anon, clé publique) : appelle
 * platform.get_org_public. Toute réponse inattendue (erreur HTTP, délai dépassé,
 * réseau) lève une erreur → "unavailable".
 */
export function supabaseOrgLookup(url: string, publishableKey: string, timeoutMs = 3_000): OrgLookup {
  const endpoint = `${url.replace(/\/+$/, "")}/rest/v1/rpc/get_org_public`;
  return async (subdomain) => {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        apikey: publishableKey,
        "Content-Type": "application/json",
        "Content-Profile": "platform",
        Accept: "application/json",
      },
      body: JSON.stringify({ p_subdomain: subdomain }),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`get_org_public : HTTP ${res.status}`);
    const rows: unknown = await res.json();
    if (!Array.isArray(rows)) throw new Error("get_org_public : réponse inattendue");
    return rows.length > 0;
  };
}
