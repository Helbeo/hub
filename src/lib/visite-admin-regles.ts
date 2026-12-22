// Visite guidée de l'administration (migration 24) : les étapes, dans l'ordre, et la
// règle de démarrage. Sans dépendance : testé seul (tests/unit/visite-admin.test.ts).
// Affichage : src/components/admin/visite-admin.tsx. La base retient la fin de la visite
// (platform.finish_admin_tour) ; elle ne s'affiche qu'une fois, sauf relance par l'admin.
import type { Mots } from "./clients-regles.ts";

export type EtapeVisite = {
  id: string;
  /** Page où l'étape s'affiche (la visite y mène en passant d'une étape à l'autre). */
  page: string;
  /** Élément mis en lumière : valeur de son attribut data-visite (null : carte seule). */
  cible: string | null;
  titre: string;
  texte: string;
};

/** Cible du bouton « Administration » de l'accueil. */
export const CIBLE_ADMINISTRATION = "administration";
/** Cible du bouton « Visite guidée » (relance) de la navigation de l'administration. */
export const CIBLE_RELANCE = "relance-visite";

/**
 * Étapes de la visite : accueil (bouton « Administration »), puis chaque menu de
 * l'administration, sur sa page. « Concours PRONOS » seulement si le module est actif.
 * Les cibles des menus sont leurs adresses (attribut data-visite des liens de navigation).
 */
export function etapesVisite({ mots, pronos }: { mots: Mots; pronos: boolean }): EtapeVisite[] {
  const etapes: EtapeVisite[] = [
    {
      id: "bienvenue",
      page: "/",
      cible: CIBLE_ADMINISTRATION,
      titre: "Bienvenue dans votre espace admin",
      texte: `Vous administrez le HUB ${mots.du}. Cette courte visite vous montre où tout se trouve : tout commence par ce bouton « Administration ».`,
    },
    {
      id: "invitations",
      page: "/admin/invitations",
      cible: "/admin/invitations",
      titre: "Invitations : faites entrer les salariés",
      texte:
        "Créez un code individuel pour une personne, ou un code collectif à afficher (lien, QR code, affiche à imprimer). Commencez par là : sans invitation, personne ne peut rejoindre l'espace, sauf les adresses des domaines autorisés.",
    },
    {
      id: "membres",
      page: "/admin/membres",
      cible: "/admin/membres",
      titre: "Membres : qui a rejoint",
      texte: `Retrouvez chaque personne qui a rejoint ${mots.le}, avec son rôle et sa date d'arrivée. Vous pouvez retirer un membre qui ne fait plus partie ${mots.du}.`,
    },
    {
      id: "message",
      page: "/admin/annonce",
      cible: "/admin/annonce",
      titre: "Message : un mot pour tout le monde",
      texte: "Publiez un message court, affiché en haut de l'accueil de chaque salarié. Retirez-le quand il n'est plus d'actualité.",
    },
    {
      id: "evenements",
      page: "/admin/evenements",
      cible: "/admin/evenements",
      titre: "Événements : sorties, soirées, permanences",
      texte: "Créez un événement : il apparaît sur l'accueil, et les salariés s'y inscrivent en un clic. Vous voyez ici qui est inscrit.",
    },
  ];
  if (pronos) {
    etapes.push({
      id: "pronos",
      page: "/admin/evenements",
      cible: "/pronos/admin",
      titre: "Concours PRONOS",
      texte: "Organisez les concours de pronostics : choix de la compétition, scores des matchs, questions bonus, ligues entre collègues.",
    });
  }
  etapes.push({
    id: "fin",
    page: "/admin/evenements",
    cible: CIBLE_RELANCE,
    titre: "C'est à vous !",
    texte: "Revoyez cette visite quand vous voulez avec « Visite guidée ». Le lien « Accueil » vous ramène aux applications.",
  });
  return etapes;
}

/** Valeur gardée dans le navigateur pendant la visite : numéro de l'étape, ou « fini ». */
export const VISITE_FINIE = "fini";

/**
 * Étape à afficher, ou null :
 * - visite en cours (numéro gardé) : cette étape, si elle est sur la page affichée ;
 * - visite finie ou passée dans cet onglet : rien ;
 * - sinon, visite encore à faire (base) : la première étape de la page affichée.
 */
export function etapeAffichee(etapes: readonly EtapeVisite[], page: string, garde: string | null, aFaire: boolean): number | null {
  if (garde === VISITE_FINIE) return null;
  if (garde !== null) {
    const n = /^\d{1,2}$/.test(garde) ? Number(garde) : -1;
    return etapes[n]?.page === page ? n : null;
  }
  if (!aFaire) return null;
  const n = etapes.findIndex((e) => e.page === page);
  return n >= 0 ? n : null;
}
