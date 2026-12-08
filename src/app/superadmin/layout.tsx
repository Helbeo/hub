// Espace super-admin (migration 22) : clients du HUB (CSE et sociétés), création d'un
// client et accès de son premier admin. Servi sur le sous-domaine du super-admin (comme
// l'Éditeur des scores) ; réservé aux super-admins. Tout autre cas (visiteur, membre,
// admin de CSE) → page « introuvable », sans contenu. Chaque page et chaque action refait
// le contrôle (un layout n'empêche pas la page de s'exécuter), et la base aussi.
import { Suspense } from "react";
import { CadreAdmin } from "@/components/admin/cadre-admin";
import { EcranChargement } from "@/components/squelette";
import { exigerSuperAdmin } from "@/lib/super-admin";

const LIENS = [
  { href: "/superadmin", libelle: "Clients" },
  { href: "/superadmin/nouveau", libelle: "Nouveau client" },
  { href: "/", libelle: "Accueil" },
];

export default function SuperAdminLayout({ children }: LayoutProps<"/superadmin">) {
  return (
    <Suspense fallback={<EcranChargement ecran="admin" />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = await exigerSuperAdmin();
  return (
    <CadreAdmin nom="Super-admin" branding={session.tenant.branding} liens={LIENS}>
      {children}
    </CadreAdmin>
  );
}
