// Éditeur des scores PRONOS (P6) : super-admins seulement, PRONOS actif sur le CSE de
// l'adresse. Tout autre cas → page « introuvable », sans contenu. Cadre de
// l'administration (thème clair). Chaque page et chaque action refait le contrôle.
import { Suspense } from "react";
import { CadreAdmin } from "@/components/admin/cadre-admin";
import { exigerModule } from "@/lib/modules";
import { exigerEditeur } from "@/lib/pronos-editeur";
import { EcranChargement } from "@/components/squelette";

const LIENS = [
  { href: "/pronos/editeur", libelle: "Scores" },
  { href: "/pronos", libelle: "Voir PRONOS" },
];

export default function EditeurLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<EcranChargement ecran="admin" />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = await exigerEditeur(await exigerModule("pronos"));
  return (
    <CadreAdmin nom={session.tenant.name} branding={session.tenant.branding} liens={LIENS}>
      {children}
    </CadreAdmin>
  );
}
