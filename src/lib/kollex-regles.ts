// Création du CSE côté Kollex depuis « Nouveau client » (décision de Lucas du 09/12/2026).
// Kollex a sa propre base et ses propres comptes en attendant sa migration dans le HUB :
// le HUB y crée le CSE (même sous-domaine), sa « Collection de base » et le premier admin,
// comme `npm run org:create` de Kollex (scripts/create-org.mjs). Règles sans dépendance,
// testées seules (tests/unit/kollex.test.ts) ; l'accès à la base : src/lib/supabase/kollex.ts.

/** Domaine de l'ancien site Kollex (pont vers kollek-dev, gardé jusqu'à K8, décision du 22/12/2026). */
export const DOMAINE_KOLLEX_FR = "kollex.fr";

/** Résultat montré au super-admin après la création du client. */
export type ResultatKollex =
  | { statut: "cree"; cseExistait: boolean; adminExistait: boolean }
  | { statut: "non_configure" }
  | { statut: "erreur"; erreur: string };

/**
 * Faut-il créer le CSE dans Kollex en enregistrant les modules d'un client existant ?
 * Seulement quand Kollex passe de fermé à ouvert et que le super-admin a laissé la case cochée
 * (décision de Lucas du 22/12/2026) : un simple réenregistrement ne touche jamais à Kollex.
 */
export function creationKollexDemandee(d: { avant: string[]; apres: string[]; caseCochee: boolean }): boolean {
  return d.caseCochee && d.apres.includes("kollex") && !d.avant.includes("kollex");
}

/** Phrase ajoutée à « Modules enregistrés. » quand Kollex vient d'être ouvert (vide si rien n'a été fait). */
export function messageOuvertureKollex(r: ResultatKollex | null, email: string): string {
  if (r?.statut !== "cree") return "";
  return ` Kollex : ${r.cseExistait ? "le CSE existait déjà, ses données sont gardées" : "CSE créé"}. ${email} en est admin et s'y connecte en demandant un lien sur Kollex.`;
}

/** Suppression du CSE côté Kollex, après la suppression du client dans le HUB. */
// « non_relie » : la case Kollex n'était pas cochée (module inactif) pour ce client ; rien
// n'est supprimé dans Kollex, même si un CSE y a le même sous-domaine (audit du 13/12/2026).
export type SuppressionKollex =
  | { statut: "supprime"; comptes: number }
  | { statut: "absent" }
  | { statut: "non_relie" }
  | { statut: "non_configure" }
  | { statut: "erreur" };

/** Phrase ajoutée au message de suppression (vide si Kollex n'est pas relié). */
export function messageSuppressionKollex(r: SuppressionKollex, sousDomaine: string): string {
  switch (r.statut) {
    case "supprime":
      return ` Kollex : CSE ${sousDomaine} supprimé, avec ${r.comptes} compte${r.comptes > 1 ? "s" : ""}.`;
    case "absent":
      return " Kollex : aucun CSE à ce sous-domaine.";
    case "non_relie":
      return " Kollex n'était pas activé pour ce client : rien n'a été supprimé côté Kollex.";
    case "erreur":
      return ` Kollex : le CSE ${sousDomaine} n'a pas pu être supprimé ; à supprimer à part côté Kollex.`;
    default:
      return "";
  }
}

/** Même règle que organizations.subdomain de Kollex. */
const SOUS_DOMAINE_KOLLEX = /^[a-z0-9-]{3,40}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const DOMAINE = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

export type DemandeKollex = { sousDomaine: string; nom: string; emailAdmin: string; domaines: string[] };

/** Contrôle d'une demande (formulaire « Réessayer » compris) ; null si refusée. */
export function demandeKollex(d: { sousDomaine: unknown; nom: unknown; emailAdmin: unknown; domaines: unknown }): DemandeKollex | null {
  const sousDomaine = String(d.sousDomaine ?? "").trim().toLowerCase();
  const nom = String(d.nom ?? "").trim();
  const emailAdmin = String(d.emailAdmin ?? "").trim().toLowerCase();
  const domaines = [...new Set((Array.isArray(d.domaines) ? d.domaines : String(d.domaines ?? "").split(","))
    .map((x) => String(x).trim().toLowerCase()).filter(Boolean))];
  if (!SOUS_DOMAINE_KOLLEX.test(sousDomaine)) return null;
  if (nom.length < 1 || nom.length > 120) return null;
  if (!EMAIL.test(emailAdmin)) return null;
  if (domaines.length > 20 || !domaines.every((x) => DOMAINE.test(x))) return null;
  return { sousDomaine, nom, emailAdmin, domaines };
}

/** Nom affiché proposé d'après l'adresse (« marie.dupont@exemple.fr » → « Marie Dupont »), comme Kollex. */
export function nomAfficheKollex(email: string): string {
  const nom = email.split("@")[0].replace(/[._-]+/g, " ").split(/\s+/).filter(Boolean)
    .map((m) => m.charAt(0).toUpperCase() + m.slice(1)).join(" ").slice(0, 40);
  return nom.length > 0 ? nom : "Admin";
}

/**
 * Adresse du projet Kollex : https://<ref>.supabase.co, ou une base locale (tests).
 * Refusée si c'est la base du HUB (les deux bases ne doivent jamais être confondues).
 */
export function urlKollexValide(url: string, urlHub: string | undefined): boolean {
  const u = url.trim().replace(/\/$/, "");
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(u) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(u)) return false;
  return u !== (urlHub ?? "").trim().replace(/\/$/, "");
}
