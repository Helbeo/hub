// Petites annonces (migration 29) : réservées aux membres d'un CSE qui a le module actif.
// Tout autre cas (visiteur, compte sans CSE ou d'un autre CSE, module non activé ou
// suspendu) → page « introuvable », sans redirection et sans contenu du module : un lien
// partagé ne montre rien hors du CSE.
// Les pages et les actions appellent aussi exigerModule / getModuleSession : un layout
// n'empêche pas la page de s'exécuter. Pas de métadonnées propres (titre d'onglet) :
// elles partiraient avant le contrôle.
import { Suspense } from "react";
import { EcranCse } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";
import { EcranChargement } from "@/components/squelette";

export default function AnnoncesLayout({ children }: LayoutProps<"/annonces">) {
  return (
    <Suspense fallback={<EcranChargement ecran="cse" large />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = await exigerModule("annonces");
  // Sans panneau : les pages posent leurs propres cartes ; sur ordinateur (large), la grille
  // des annonces prend toute la largeur.
  return (
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding} panneau={false} large>
      {children}
    </EcranCse>
  );
}
