// Module SONDAGES (migration 28) : réservé aux membres d'un CSE qui a le module actif.
// Tout autre cas (visiteur, compte sans CSE ou d'un autre CSE, module non activé ou
// suspendu) → page « introuvable », sans redirection et sans contenu du module.
// Le cadre vient des groupes : écran salarié (« (salarie) », thème clair D1) et gestion
// des sondages (« admin », cadre de l'administration), qui refont le contrôle.
// Chaque page appelle aussi exigerModule : un layout n'empêche pas la page de s'exécuter.
// Pas de métadonnées propres (titre d'onglet) : elles partiraient avant le contrôle.
import { Suspense } from "react";
import { exigerModule } from "@/lib/modules";
import { EcranChargement } from "@/components/squelette";

export default function SondagesLayout({ children }: LayoutProps<"/sondages">) {
  return (
    <Suspense fallback={<EcranChargement ecran="cse" />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  await exigerModule("sondages");
  return <>{children}</>;
}
