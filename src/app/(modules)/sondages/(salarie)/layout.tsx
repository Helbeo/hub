// Écran salarié de SONDAGES (migration 28) : cadre du CSE (thème clair, D1). Garde du module refaite ici.
import { Suspense } from "react";
import { EcranCse } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";
import { EcranChargement } from "@/components/squelette";

export default function SalarieLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<EcranChargement ecran="cse" />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = await exigerModule("sondages");
  return (
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding}>
      {children}
    </EcranCse>
  );
}
