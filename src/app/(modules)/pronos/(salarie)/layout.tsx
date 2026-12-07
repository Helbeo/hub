// Écrans salarié de PRONOS (P4) : cadre du CSE (thème clair, D1). Garde du module refaite ici.
import { Suspense } from "react";
import { EcranCse } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";

export default function SalarieLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="p-6 text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = await exigerModule("pronos");
  return (
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding}>
      {children}
    </EcranCse>
  );
}
