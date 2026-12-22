// Gestion du jeu KOLLEX (K5) : admins du CSE seulement, module actif (pas d'admin propre à
// Kollex : l'admin du CSE gère, décision du 13/12/2026). Tout autre cas → « introuvable », sans
// contenu. Cadre de l'administration du HUB ; les éléments du jeu (cartes, raretés) gardent les
// tokens de Kollex (data-module="kollex"). Chaque page et chaque action refait le contrôle.
import { Suspense } from "react";
import { CadreAdmin } from "@/components/admin/cadre-admin";
import { EcranChargement } from "@/components/squelette";
import { exigerAdminKollex } from "@/lib/kollex/admin";
import { exigerModule } from "@/lib/modules";

const LIENS = [
  { href: "/kollex/admin", libelle: "Kollex" },
  { href: "/kollex/admin/catalogue", libelle: "Catalogue" },
  { href: "/kollex/admin/cadeaux", libelle: "Cadeaux" },
  { href: "/kollex/admin/tickets-or", libelle: "Tickets d'or" },
  { href: "/kollex/admin/badges", libelle: "Badges" },
  { href: "/kollex/admin/reglages", libelle: "Réglages" },
  { href: "/kollex/admin/journal", libelle: "Journal" },
  { href: "/kollex/admin/signaler", libelle: "Signaler" },
  { href: "/kollex", libelle: "Jouer" },
  { href: "/admin/invitations", libelle: "Administration" },
];

export default function AdminKollexLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<EcranChargement ecran="admin" />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = exigerAdminKollex(await exigerModule("kollex"));
  return (
    <CadreAdmin nom={session.tenant.name} branding={session.tenant.branding} liens={LIENS}>
      <div data-module="kollex" className="flex flex-col gap-6">
        {children}
      </div>
    </CadreAdmin>
  );
}
