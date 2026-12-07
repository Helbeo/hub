// Module JARGO (J1) : réservé aux membres d'un CSE qui a le module actif.
// Tout autre cas (visiteur, compte sans CSE ou d'un autre CSE, module non activé ou
// suspendu) → page « introuvable », sans redirection et sans contenu du module.
// La page et l'action appellent aussi exigerModule / getModuleSession : un layout
// n'empêche pas la page de s'exécuter. Pas de métadonnées propres (titre d'onglet) :
// elles partiraient avant le contrôle.
import { Suspense } from "react";
import { EcranCse } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";
import { EcranChargement } from "@/components/squelette";

export default function JargoLayout({ children }: LayoutProps<"/jargo">) {
  return (
    <Suspense fallback={<EcranChargement ecran="cse" forme="jeu" />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = await exigerModule("jargo");
  // Sans panneau : la grille et le clavier prennent toute la largeur de l'écran ; sur ordinateur
  // (large), le jeu est au centre et les panneaux du CSE sur les côtés.
  return (
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding} panneau={false} large>
      {children}
    </EcranCse>
  );
}
