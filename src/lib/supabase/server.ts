import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { getSupabaseEnv } from "./env";
import { sessionCookieOptions } from "./cookies";

/**
 * Client Supabase de session pour les Server Components, Server Actions et Route
 * Handlers (repris de Kollex). Schéma par défaut : `platform` (rien dans `public`).
 * Les données dépendent toujours de la requête (cookies) : rien n'est préparé au
 * moment de la construction du site.
 */
export async function createClient() {
  // Les cookies d'abord : une page qui en dépend n'est jamais préparée à la construction du site.
  const cookieStore = await cookies();
  // La bibliothèque Supabase lit l'heure (Date.now) à chaque requête : io() le déclare à Next.js.
  await io();
  const { url, publishableKey } = getSupabaseEnv();

  return createServerClient(url, publishableKey, {
    db: { schema: "platform" },
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Appelé depuis un Server Component : l'écriture des cookies est impossible ici.
          // Sans conséquence : le proxy rafraîchit la session à chaque requête.
        }
      },
    },
  });
}
