// Garde des modules (T6a) — même modèle que la garde de /admin (T5c) :
// appelée par le layout du module, par CHAQUE page et par CHAQUE action du module
// (contrôlé par tests/unit/modules.test.ts) ; un layout n'empêche pas la page de
// s'exécuter (documentation de Next.js). La base vérifiera encore, dans les
// politiques RLS des schémas de module (platform_private.module_enabled).
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { briquesOuvertes, moduleActif, rubriquesOfficielles, tuilesModules, type CodeModule } from "@/lib/modules-regles";

/** Session « ok » (membre du CSE de l'adresse) dont le CSE a ce module actif ; sinon null. */
export async function getModuleSession(code: CodeModule) {
  const session = await getSession();
  if (session?.kind !== "ok") return null;
  return moduleActif(session.modules, code) ? session : null;
}

/** Comme getModuleSession ; sinon page « introuvable » (aucune redirection). */
export async function exigerModule(code: CodeModule) {
  const session = await getModuleSession(code);
  if (!session) notFound();
  return session;
}

/** Tuiles de l'accueil : modules actifs du CSE (aucune hors session « ok »). */
export async function tuilesDuCse() {
  const session = await getSession();
  if (session?.kind !== "ok") return [];
  return tuilesModules(session.modules);
}

/** Rubriques actives de l'espace « Votre CSE » (migration 31), pour l'accueil ; aucune hors session « ok ». */
export async function rubriquesOfficiellesDuCse() {
  const session = await getSession();
  if (session?.kind !== "ok") return [];
  return rubriquesOfficielles(session.modules);
}

/** Briques ouvertes au CSE, masquées comprises (/admin/briques) ; la page vérifie d'abord le rôle admin. */
export async function briquesDuCse() {
  return briquesOuvertes((await getSession())?.modules ?? []);
}
