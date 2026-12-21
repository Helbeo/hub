// S'exécute avant chaque page (adapté de src/proxy.ts de Kollex) :
//  1. détermine le CSE de la requête (sous-domaine ; ?cse= et cookie en dev seulement)
//     et le transmet aux pages dans l'en-tête interne x-hub-cse, toujours supprimé
//     puis recalculé ici (impossible de le forcer depuis le navigateur) ;
//  2. vérifie que ce CSE existe, AVANT la réponse, pour renvoyer un vrai 404
//     (src/lib/proxy-pages.ts ; une réécriture vers une page garderait le statut 200) :
//     CSE inconnu ou absent → 404 « CSE introuvable » (même page dans les deux cas) ;
//     base injoignable → 503 (on n'affirme jamais à tort qu'un CSE n'existe pas).
//  3. pour un CSE existant seulement : rafraîchit la session Supabase (cookies), comme
//     Kollex. Cookie limité au sous-domaine, httpOnly (src/lib/supabase/cookies.ts).
// Espace de la plateforme (super-admins) : admin.<domaine>, rattaché à aucun CSE. Ses
// adresses (/, /nouveau, /connexion…) sont réécrites vers src/app/plateforme, avec l'en-tête
// interne x-hub-plateforme (toujours supprimé puis recalculé ici) ; sa session est la
// sienne (cookie limité à admin.<domaine>). Les chemins /plateforme… ne sont jamais servis
// tels quels, sur aucun hôte.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  CSE_COOKIE,
  CSE_PARAM,
  PLATEFORME_HEADER,
  TENANT_HEADER,
  cheminPlateforme,
  estCheminPlateforme,
  isPlateformeHost,
  readAppEnv,
  resolveTenant,
} from "@/lib/tenant";
import { createOrgChecker, supabaseOrgLookup, type OrgLookup } from "@/lib/tenant-check";
import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/env";
import { sessionCookieOptions } from "@/lib/supabase/cookies";
import { cseNotFoundResponse, pageNotFoundResponse, unavailableResponse } from "@/lib/proxy-pages";

// Recherche par l'API Supabase avec la clé publique (rôle anon). Sans configuration :
// erreur → 503, jamais « inconnu ».
const lookup: OrgLookup = (subdomain) => {
  if (!isSupabaseConfigured()) throw new Error("Supabase non configuré");
  const { url, publishableKey } = getSupabaseEnv();
  return supabaseOrgLookup(url, publishableKey)(subdomain);
};
// Cache de 60 s (positifs et négatifs), propre à chaque instance du serveur.
const checkOrg = createOrgChecker(lookup);

export async function proxy(request: NextRequest) {
  // Hôte d'origine : x-forwarded-host en priorité (Vercel, et rechargements internes
  // de Next.js après une action serveur). Choisir un CSE ne donne aucun droit.
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  const env = readAppEnv();

  // Chemins internes de la plateforme : jamais servis tels quels (404, sur tout hôte).
  if (estCheminPlateforme(request.nextUrl.pathname)) return pageNotFoundResponse();
  if (isPlateformeHost(host, env.rootDomain)) return plateforme(request);

  const tenant = resolveTenant({
    host,
    queryCse: request.nextUrl.searchParams.get(CSE_PARAM),
    cookieCse: request.cookies.get(CSE_COOKIE)?.value ?? null,
    env,
  });

  const forwardHeaders = (subdomain: string) => {
    const h = new Headers(request.headers);
    h.delete(TENANT_HEADER);
    h.delete(PLATEFORME_HEADER);
    h.set(TENANT_HEADER, subdomain);
    return h;
  };

  const subdomain = tenant.subdomain;
  const status = subdomain ? await checkOrg(subdomain) : "unknown";
  if (status === "unavailable") return unavailableResponse();

  if (!subdomain || status === "unknown") {
    // Même réponse pour un CSE inconnu et pour l'absence de CSE (domaine racine compris).
    // Le cookie de choix (dev) qui désignerait un CSE inconnu est effacé.
    const notFound = cseNotFoundResponse();
    if (request.cookies.has(CSE_COOKIE)) notFound.cookies.delete(CSE_COOKIE);
    return notFound;
  }

  let response = NextResponse.next({ request: { headers: forwardHeaders(subdomain) } });

  // Session Supabase : rafraîchit le jeton si besoin (ne pas retirer).
  response = await rafraichirSession(request, response, () => NextResponse.next({ request: { headers: forwardHeaders(subdomain) } }));

  // Cookie de choix (dev) : mémorisé seulement si le CSE existe.
  const secure = request.nextUrl.protocol === "https:";
  if (tenant.setCookie) {
    response.cookies.set(CSE_COOKIE, tenant.setCookie, { path: "/", httpOnly: true, sameSite: "lax", secure });
  } else if (tenant.clearCookie) {
    response.cookies.delete(CSE_COOKIE);
  }
  return response;
}

/**
 * Session Supabase : rafraîchit le jeton si besoin. Les cookies renouvelés sont recopiés
 * dans la requête (pour la page) et dans une nouvelle réponse (`suite`).
 */
async function rafraichirSession(request: NextRequest, initiale: NextResponse, suite: () => NextResponse): Promise<NextResponse> {
  let response = initiale;
  const { url, publishableKey } = getSupabaseEnv();
  const supabase = createServerClient(url, publishableKey, {
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = suite();
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  try {
    await supabase.auth.getClaims();
  } catch {
    // Serveur d'auth injoignable : la page s'affiche en visiteur non connecté.
  }
  return response;
}

/**
 * admin.<domaine> : espace de la plateforme, rattaché à aucun CSE. Chaque adresse est
 * réécrite vers src/app/plateforme (« / » → « /plateforme »), sans en-tête de CSE ; les
 * pages vérifient l'en-tête x-hub-plateforme, puis le compte (super-admin).
 */
async function plateforme(request: NextRequest) {
  if (!isSupabaseConfigured()) return unavailableResponse();
  const destination = request.nextUrl.clone();
  destination.pathname = cheminPlateforme(request.nextUrl.pathname);
  const headers = new Headers(request.headers);
  headers.delete(TENANT_HEADER);
  headers.delete(PLATEFORME_HEADER);
  headers.set(PLATEFORME_HEADER, "1");
  const suite = () => NextResponse.rewrite(destination, { request: { headers } });
  const response = await rafraichirSession(request, suite(), suite);
  // Le choix de CSE (dev) n'a pas de sens ici.
  if (request.cookies.has(CSE_COOKIE)) response.cookies.delete(CSE_COOKIE);
  return response;
}

export const config = {
  // Toujours servis, même sans CSE : fichiers de Next.js, icônes, manifeste PWA, robots.txt,
  // sons de Kollex (K4a, public/kollex/audio).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|manifest.webmanifest|robots.txt|.*\\.(?:png|svg|ico|webp|jpg|mp3)$).*)"],
};
