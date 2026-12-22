// Administration des concours PRONOS (P5a) : admins du CSE seulement, PRONOS actif.
// Tout autre cas → page « introuvable » (comme /admin et un module inactif), sans contenu.
// Cadre de l'administration (thème clair). Chaque page et chaque action refait le contrôle.
import { Suspense } from "react";
import { CadreAdmin } from "@/components/admin/cadre-admin";
import { exigerModule } from "@/lib/modules";
import { exigerAdminPronos } from "@/lib/pronos-admin";
import { EcranChargement } from "@/components/squelette";

const LIENS = [
  { href: "/pronos/admin", libelle: "Concours" },
  { href: "/pronos/admin/scores", libelle: "Scores" },
  { href: "/pronos", libelle: "Voir PRONOS" },
  { href: "/admin/invitations", libelle: "Administration" },
];

export default function AdminPronosLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<EcranChargement ecran="admin" />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = exigerAdminPronos(await exigerModule("pronos"));
  return (
    <CadreAdmin nom={session.tenant.name} branding={session.tenant.branding} liens={LIENS}>
      {children}
    </CadreAdmin>
  );
}
