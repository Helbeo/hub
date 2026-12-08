import { seDeconnecterPlateforme } from "@/app/plateforme/connexion/actions";

/** Déconnexion de l'espace de la plateforme (session de admin.<domaine> seulement). */
export function BoutonDeconnexionPlateforme() {
  return (
    <form action={seDeconnecterPlateforme}>
      <button type="submit" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
        Se déconnecter
      </button>
    </form>
  );
}
