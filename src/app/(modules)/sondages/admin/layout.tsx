// Gestion des sondages (migration 28) : admins du CSE seulement, SONDAGES actif.
// Tout autre cas → page « introuvable » (comme /admin et un module inactif), sans contenu.
// Cadre de l'administration (thème clair). Chaque page et chaque action refait le contrôle.
import { Suspense } from "react";
import { CadreAdmin } from "@/components/admin/cadre-admin";
import { exigerModule } from "@/lib/modules";
import { exigerAdminSondages } from "@/lib/sondages";
import { EcranChargement } from "@/components/squelette";

const LIENS = [
  { href: "/sondages/admin", libelle: "Sondages" },
  { href: "/sondages", libelle: "Voir les sondages" },
  { href: "/admin/invitations", libelle: "Administration" },
];

export default function AdminSondagesLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<EcranChargement ecran="admin" />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = exigerAdminSondages(await exigerModule("sondages"));
  return (
    <CadreAdmin nom={session.tenant.name} branding={session.tenant.branding} liens={LIENS}>
      {children}
    </CadreAdmin>
  );
}
