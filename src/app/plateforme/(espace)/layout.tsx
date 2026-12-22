// Espace de la plateforme (super-admins) : admin.<domaine>, au-dessus de tous les clients
// (décision de Lucas, 08/12/2026) ; il n'est rattaché à aucun CSE. Le proxy réécrit ses
// adresses (« / », « /nouveau », « /pronos ») vers src/app/plateforme. Réservé aux super-admins :
// hors de admin.<domaine> → « introuvable » ; visiteur ou autre compte → /connexion.
// Chaque page et chaque action refait le contrôle (un layout n'empêche pas la page de
// s'exécuter), et la base aussi (list_clients, create_client, invite_client_admin).
import { Suspense } from "react";
import { CadreAdmin } from "@/components/admin/cadre-admin";
import { EcranChargement } from "@/components/squelette";
import { BoutonDeconnexionPlateforme } from "@/components/superadmin/deconnexion";
import { exigerSuperAdmin } from "@/lib/super-admin";

const LIENS = [
  { href: "/", libelle: "Clients" },
  { href: "/nouveau", libelle: "Nouveau client" },
  { href: "/pronos", libelle: "Calendrier PRONOS" },
];

export default function EspacePlateformeLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<EcranChargement ecran="admin" />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  await exigerSuperAdmin();
  return (
    <CadreAdmin nom="Plateforme : tous les clients" branding={{}} liens={LIENS} fin={<BoutonDeconnexionPlateforme />}>
      {children}
    </CadreAdmin>
  );
}
