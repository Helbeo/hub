// Règles des modules d'un CSE (T6a), sans dépendance à Next ni à Supabase :
// testées seules (tests/unit/modules.test.ts).

/**
 * Modules qui ont une page dans l'application, dans l'ordre des tuiles de l'accueil.
 * Un module du catalogue (platform.modules) absent d'ici n'a pas de tuile, même s'il est
 * activé pour le CSE. Kollex (intégré au HUB, K6 du 22/12/2026) vient en premier.
 */
export const MODULES_DISPONIBLES = ["kollex", "pronos", "jargo", "idees", "sondages", "annonces"] as const;
export type CodeApplication = (typeof MODULES_DISPONIBLES)[number];

/**
 * Rubriques du CSE (migration 26 : « Mes avantages » ; migration 31 : « Vos élus » ;
 * migration 33 : « Comptes rendus » ; migration 34 : « Vos droits ») : modules
 * du catalogue, activés CSE par CSE comme les applications, qui ont une page dans l'application
 * mais PAS de tuile parmi « Vos applications » (les jeux) : l'accueil leur donne leur propre section.
 */
export const MODULES_RUBRIQUES = ["avantages", "elus", "reunions", "droits"] as const;
export type CodeRubrique = (typeof MODULES_RUBRIQUES)[number];

/**
 * Espace officiel « Votre CSE » (décision de Lucas du 09/12/2026 : une brique par partie,
 * activable séparément) : rubriques réunies dans la section « Votre CSE » de l'accueil, dans
 * cet ordre : Vos élus (élections comprises), Comptes rendus, Vos droits.
 */
export const RUBRIQUES_OFFICIELLES = ["elus", "reunions", "droits"] as const satisfies readonly CodeRubrique[];
export type CodeRubriqueOfficielle = (typeof RUBRIQUES_OFFICIELLES)[number];

/** Modules qui ont une page dans l'application (garde exigerModule). */
export type CodeModule = CodeApplication | CodeRubrique;

/** Ligne de platform.org_modules lue sous RLS (membres de leur CSE), avec le nom du catalogue. */
export type LigneModule = { module: string; disabled_at: string | null; hidden_at: string | null; modules: { name: string } | null };

export type Tuile = { code: CodeApplication; nom: string; href: `/${CodeApplication}` };

/** Vrai si le module est ouvert au CSE et non masqué par son admin (même règle que platform_private.module_enabled). */
export function moduleActif(lignes: readonly LigneModule[], code: CodeModule): boolean {
  return lignes.some((l) => l.module === code && l.disabled_at === null && l.hidden_at === null);
}

/** Tuiles de l'accueil : modules actifs qui ont une page, dans l'ordre de MODULES_DISPONIBLES. */
export function tuilesModules(lignes: readonly LigneModule[]): Tuile[] {
  const nom = (code: string) => lignes.find((l) => l.module === code)?.modules?.name ?? code.toUpperCase();
  return MODULES_DISPONIBLES.filter((code) => moduleActif(lignes, code)).map((code): Tuile => ({ code, nom: nom(code), href: `/${code}` as const }));
}

/** Rubriques de l'espace « Votre CSE » actives pour le CSE, dans l'ordre de RUBRIQUES_OFFICIELLES. */
export function rubriquesOfficielles(lignes: readonly LigneModule[]): CodeRubriqueOfficielle[] {
  return RUBRIQUES_OFFICIELLES.filter((code) => moduleActif(lignes, code));
}

/** Brique ouverte au client par la plateforme, affichée ou masquée par l'admin (/admin/briques, migration 43). */
export type Brique = { code: string; nom: string; visible: boolean };

/** Briques ouvertes au CSE, par ordre alphabétique ; une brique fermée par la plateforme n'y figure pas. */
export function briquesOuvertes(lignes: readonly LigneModule[]): Brique[] {
  return lignes
    .filter((l) => l.disabled_at === null)
    .map((l) => ({ code: l.module, nom: l.modules?.name ?? l.module, visible: l.hidden_at === null }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}
