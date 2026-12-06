// Règles des modules d'un CSE (T6a), sans dépendance à Next ni à Supabase :
// testées seules (tests/unit/modules.test.ts).

/**
 * Modules qui ont une page dans l'application, dans l'ordre des tuiles de l'accueil.
 * Un module du catalogue (platform.modules) absent d'ici et de MODULES_EXTERNES n'a
 * pas de tuile, même s'il est activé pour le CSE.
 */
export const MODULES_DISPONIBLES = ["pronos", "jargo"] as const;
export type CodeModule = (typeof MODULES_DISPONIBLES)[number];

/**
 * Modules hébergés hors du HUB : leur tuile ouvre leur site dans un nouvel onglet.
 * Kollex garde son propre domaine en attendant sa migration dans le HUB ; sa tuile
 * vient en première position. Adresse fixe, sans paramètre : rien du CSE ni du compte
 * ne part vers l'autre site.
 */
export const MODULES_EXTERNES = { kollex: "https://kollex.fr" } as const;
export type CodeModuleExterne = keyof typeof MODULES_EXTERNES;

/** Ligne de platform.org_modules lue sous RLS (membres de leur CSE), avec le nom du catalogue. */
export type LigneModule = { module: string; disabled_at: string | null; modules: { name: string } | null };

export type Tuile =
  | { code: CodeModule; nom: string; href: `/${CodeModule}`; externe: false }
  | { code: CodeModuleExterne; nom: string; href: (typeof MODULES_EXTERNES)[CodeModuleExterne]; externe: true };

/** Vrai si le module est activé pour le CSE et non suspendu (même règle que platform_private.module_enabled). */
export function moduleActif(lignes: readonly LigneModule[], code: CodeModule | CodeModuleExterne): boolean {
  return lignes.some((l) => l.module === code && l.disabled_at === null);
}

/** Tuiles de l'accueil : modules externes actifs (Kollex en premier), puis modules actifs qui ont une page. */
export function tuilesModules(lignes: readonly LigneModule[]): Tuile[] {
  const nom = (code: string) => lignes.find((l) => l.module === code)?.modules?.name ?? code.toUpperCase();
  const externes = (Object.keys(MODULES_EXTERNES) as CodeModuleExterne[])
    .filter((code) => moduleActif(lignes, code))
    .map((code): Tuile => ({ code, nom: nom(code), href: MODULES_EXTERNES[code], externe: true }));
  const internes = MODULES_DISPONIBLES.filter((code) => moduleActif(lignes, code)).map(
    (code): Tuile => ({ code, nom: nom(code), href: `/${code}` as const, externe: false }),
  );
  return [...externes, ...internes];
}
