// Règles des modules d'un CSE (T6a), sans dépendance à Next ni à Supabase :
// testées seules (tests/unit/modules.test.ts).

/**
 * Modules qui ont une page dans l'application, dans l'ordre des tuiles de l'accueil.
 * Un module du catalogue (platform.modules) absent d'ici et de MODULES_EXTERNES n'a
 * pas de tuile, même s'il est activé pour le CSE.
 */
export const MODULES_DISPONIBLES = ["pronos", "jargo", "idees", "sondages", "annonces"] as const;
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

/**
 * Modules en cours d'intégration (K4, 21/12/2026) : leurs pages existent dans le HUB, gardées
 * comme les autres (`/kollex`), mais leur tuile reste celle de MODULES_EXTERNES jusqu'au
 * branchement (K6, docs/phases/plan-k4.md).
 */
export const MODULES_EN_PREPARATION = ["kollex"] as const;
export type CodeEnPreparation = (typeof MODULES_EN_PREPARATION)[number];

/** Modules qui ont une page dans l'application (garde exigerModule). */
export type CodeModule = CodeApplication | CodeRubrique | CodeEnPreparation;

/**
 * Modules hébergés hors du HUB : leur tuile ouvre, dans un nouvel onglet, le site du
 * module sur le sous-domaine du CSE courant (demo-a → https://demo-a.kollex.fr).
 * Kollex garde son propre domaine en attendant sa migration dans le HUB ; sa tuile
 * vient en première position. Seul le sous-domaine du CSE part dans l'adresse (aucun
 * paramètre, rien du compte).
 */
export const MODULES_EXTERNES = { kollex: "kollex.fr" } as const;
export type CodeModuleExterne = keyof typeof MODULES_EXTERNES;

/** Sous-domaine sûr à recopier dans une adresse (même règle que src/lib/tenant.ts). */
const SOUS_DOMAINE_RE = /^[a-z0-9-]{3,40}$/;

/** Adresse du module externe pour ce CSE ; null si le sous-domaine n'a pas un format sûr. */
export function lienExterne(code: CodeModuleExterne, subdomain: string): `https://${string}` | null {
  return SOUS_DOMAINE_RE.test(subdomain) ? `https://${subdomain}.${MODULES_EXTERNES[code]}` : null;
}

/** Ligne de platform.org_modules lue sous RLS (membres de leur CSE), avec le nom du catalogue. */
export type LigneModule = { module: string; disabled_at: string | null; hidden_at: string | null; modules: { name: string } | null };

export type Tuile =
  | { code: CodeApplication; nom: string; href: `/${CodeApplication}`; externe: false }
  | { code: CodeModuleExterne; nom: string; href: `https://${string}`; externe: true };

/** Vrai si le module est ouvert au CSE et non masqué par son admin (même règle que platform_private.module_enabled). */
export function moduleActif(lignes: readonly LigneModule[], code: CodeModule | CodeModuleExterne): boolean {
  return lignes.some((l) => l.module === code && l.disabled_at === null && l.hidden_at === null);
}

/**
 * Tuiles de l'accueil : modules externes actifs (Kollex en premier, vers le sous-domaine
 * du CSE résolu par le proxy), puis modules actifs qui ont une page.
 */
export function tuilesModules(lignes: readonly LigneModule[], subdomain: string): Tuile[] {
  const nom = (code: string) => lignes.find((l) => l.module === code)?.modules?.name ?? code.toUpperCase();
  const externes = (Object.keys(MODULES_EXTERNES) as CodeModuleExterne[])
    .filter((code) => moduleActif(lignes, code))
    .flatMap((code): Tuile[] => {
      const href = lienExterne(code, subdomain);
      return href ? [{ code, nom: nom(code), href, externe: true }] : [];
    });
  const internes = MODULES_DISPONIBLES.filter((code) => moduleActif(lignes, code)).map(
    (code): Tuile => ({ code, nom: nom(code), href: `/${code}` as const, externe: false }),
  );
  return [...externes, ...internes];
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
