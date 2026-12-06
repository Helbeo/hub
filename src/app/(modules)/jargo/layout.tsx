// Module JARGO (J1, sur le modèle de PRONOS) : réservé aux membres d'un CSE qui a le module actif.
// Tout autre cas (visiteur, compte sans CSE ou d'un autre CSE, module non activé ou
// suspendu) → page « introuvable », sans redirection et sans contenu du module.
// La page appelle aussi exigerModule : un layout n'empêche pas la page de s'exécuter.
// Pas de métadonnées propres (titre d'onglet) : elles partiraient avant le contrôle.
import { Suspense } from "react";
import { EcranCse } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";

export default function JargoLayout({ children }: LayoutProps<"/jargo">) {
  return (
    <Suspense fallback={<p className="p-6 text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = await exigerModule("jargo");
  return (
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding}>
      {children}
    </EcranCse>
  );
}
