// Module KOLLEX : réservé aux membres d'un CSE qui a le module actif (admin compris : l'admin
// joue, décision du 13/12/2026). Tout autre cas → « introuvable », sans redirection et sans
// contenu du module. Le cadre vient des groupes : écrans joueur (« (joueur) », K4) et gestion
// du jeu (« admin », cadre de l'administration, K5), qui refont le contrôle.
// Chaque page et chaque action appelle aussi exigerModule / getModuleSession : un layout
// n'empêche pas la page de s'exécuter. Pas de métadonnées propres : elles partiraient avant
// le contrôle.
import { Suspense } from "react";
import { EcranChargement } from "@/components/squelette";
import { exigerModule } from "@/lib/modules";

export default function KollexLayout({ children }: LayoutProps<"/kollex">) {
  return (
    <Suspense fallback={<EcranChargement ecran="cse" forme="kollex" />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  await exigerModule("kollex");
  return <>{children}</>;
}
