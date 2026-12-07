// Écrans salarié de PRONOS (P4) : cadre du CSE (thème clair, D1). Garde du module refaite ici.
// `large` (P9) : sur ordinateur, le cadre prend la largeur de l'en-tête (deux colonnes, comme
// JARGO) au lieu d'une colonne de téléphone. Sur téléphone, rien ne change.
import { Suspense } from "react";
import { EcranCse } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";
import { EcranChargement } from "@/components/squelette";

export default function SalarieLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<EcranChargement ecran="cse" large />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = await exigerModule("pronos");
  return (
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding} large>
      {children}
    </EcranCse>
  );
}
