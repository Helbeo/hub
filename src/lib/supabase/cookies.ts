// Options du cookie de session Supabase (décision T4, CLAUDE.md) :
//  - aucun « domain » : cookie limité au sous-domaine du CSE (host-only, comme Kollex) ;
//  - httpOnly : illisible par JavaScript (aucun client Supabase dans le navigateur) ;
//  - secure partout sauf sur la base locale (http://*.localhost) ;
//  - sameSite lax.
import type { CookieOptionsWithName } from "@supabase/ssr";
import { readAppEnv } from "@/lib/tenant";

export function sessionCookieOptions(): CookieOptionsWithName {
  return {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: readAppEnv().supabaseEnv !== "local",
  };
}
