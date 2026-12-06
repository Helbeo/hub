// Règles des modules d'un CSE (T6a), sans dépendance à Next ni à Supabase :
// testées seules (tests/unit/modules.test.ts).

/**
 * Modules qui ont une page dans l'application, dans l'ordre des tuiles de l'accueil.
 * Un module du catalogue (platform.modules) absent d'ici n'a pas encore de page :
 * pas de tuile, même s'il est activé pour le CSE (kollex, en attendant sa migration).
 */
export const MODULES_DISPONIBLES = ["pronos", "jargo"] as const;
export type CodeModule = (typeof MODULES_DISPONIBLES)[number];

/** Ligne de platform.org_modules lue sous RLS (membres de leur CSE), avec le nom du catalogue. */
export type LigneModule = { module: string; disabled_at: string | null; modules: { name: string } | null };

export type Tuile = { code: CodeModule; nom: string; href: `/${CodeModule}` };

/** Vrai si le module est activé pour le CSE et non suspendu (même règle que platform_private.module_enabled). */
export function moduleActif(lignes: readonly LigneModule[], code: CodeModule): boolean {
  return lignes.some((l) => l.module === code && l.disabled_at === null);
}

/** Tuiles de l'accueil : modules actifs, non suspendus, qui ont une page. */
export function tuilesModules(lignes: readonly LigneModule[]): Tuile[] {
  return MODULES_DISPONIBLES.filter((code) => moduleActif(lignes, code)).map((code) => {
    const ligne = lignes.find((l) => l.module === code);
    return { code, nom: ligne?.modules?.name ?? code.toUpperCase(), href: `/${code}` as const };
  });
}
