// Boîte à idées (migration 27) : réservée aux membres d'un CSE qui a le module actif.
// Tout autre cas (visiteur, compte sans CSE ou d'un autre CSE, module non activé ou
// suspendu) → page « introuvable », sans redirection et sans contenu du module.
// La page et les actions appellent aussi exigerModule / getModuleSession : un layout
// n'empêche pas la page de s'exécuter. Pas de métadonnées propres (titre d'onglet) :
// elles partiraient avant le contrôle.
import { Suspense } from "react";
import { EcranCse } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";
import { EcranChargement } from "@/components/squelette";

export default function IdeesLayout({ children }: LayoutProps<"/idees">) {
  return (
    <Suspense fallback={<EcranChargement ecran="cse" large />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = await exigerModule("idees");
  // Sans panneau : la page pose ses propres cartes (formulaire, liste d'idées) ; sur
  // ordinateur (large), deux colonnes.
  return (
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding} panneau={false} large>
      {children}
    </EcranCse>
  );
}
