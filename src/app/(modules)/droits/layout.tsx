// Rubrique « Vos droits » (migration 34) : réservée aux membres d'un CSE qui a la rubrique
// active. Tout autre cas (visiteur, compte sans CSE ou d'un autre CSE, rubrique non activée ou
// suspendue) → page « introuvable », sans redirection et sans contenu de la rubrique.
// La page appelle aussi exigerModule : un layout n'empêche pas la page de s'exécuter.
// Pas de métadonnées propres (titre d'onglet) : elles partiraient avant le contrôle.
import { Suspense } from "react";
import { EcranHub } from "@/components/accueil/ecran-hub";
import { exigerModule } from "@/lib/modules";
import { sessionSuperAdmin } from "@/lib/super-admin";
import { lienPlateforme } from "@/lib/liens-cse";
import { EcranChargement } from "@/components/squelette";

export default function DroitsLayout({ children }: LayoutProps<"/droits">) {
  return (
    <Suspense fallback={<EcranChargement ecran="accueil" />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = await exigerModule("droits");
  const { display_name, role } = session.membership;
  const plateforme = (await sessionSuperAdmin(session)) ? await lienPlateforme() : null;
  return (
    <EcranHub branding={session.tenant.branding} type={session.tenant.kind} compte={{ nom: display_name, role, admin: role === "admin", lienPlateforme: plateforme }}>
      {children}
    </EcranHub>
  );
}
