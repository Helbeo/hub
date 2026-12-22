// Espace d'administration du CSE (T5c) : réservé aux admins du CSE de l'adresse.
// Tout autre cas (visiteur, membre, compte sans CSE, compte d'un autre CSE) → page
// « introuvable », sans redirection. Statut HTTP 200 (cacheComponents : le contrôle a
// lieu pendant la requête, après l'enveloppe), accepté par Lucas : aucun contenu admin
// ne part. Le contenu (en-tête, page) n'est produit qu'APRÈS le contrôle.
// Chaque page et chaque action de /admin appelle aussi exigerAdmin / getAdminSession :
// un layout n'empêche pas la page de s'exécuter (documentation de Next.js).
// Pas de métadonnées propres (titre d'onglet) : elles partiraient avant le contrôle.
import { Suspense } from "react";
import { CadreAdmin } from "@/components/admin/cadre-admin";
import { exigerAdmin } from "@/lib/espace-admin";
import { getModuleSession } from "@/lib/modules";
import { EcranChargement } from "@/components/squelette";
import { RelancerVisite, VisiteAdmin } from "@/components/admin/visite-admin";
import { motsClient } from "@/lib/clients-regles";
import { visiteAFaire } from "@/lib/visite-admin";
import { etapesVisite } from "@/lib/visite-admin-regles";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<EcranChargement ecran="admin" />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = await exigerAdmin();
  // Liens vers les concours PRONOS (P5a), les avantages (migration 26), les sondages (migration 28) et les élus
  // (migration 31) les comptes rendus (migration 33), Vos droits (migration 34) et Kollex (K5a) si le module est actif pour ce CSE.
  const [pronos, avantages, sondages, elus, reunions, droits, kollex, aFaire] = await Promise.all([
    getModuleSession("pronos"),
    getModuleSession("avantages"),
    getModuleSession("sondages"),
    getModuleSession("elus"),
    getModuleSession("reunions"),
    getModuleSession("droits"),
    getModuleSession("kollex"),
    visiteAFaire(),
  ]);
  const liens = [
    { href: "/admin/invitations", libelle: "Invitations" },
    { href: "/admin/membres", libelle: "Membres" },
    { href: "/admin/briques", libelle: "Briques" },
    { href: "/admin/annonce", libelle: "Message" },
    { href: "/admin/evenements", libelle: "Événements" },
    ...(avantages ? [{ href: "/admin/avantages", libelle: "Avantages" }] : []),
    ...(elus ? [{ href: "/admin/elus", libelle: "Élus" }] : []),
    ...(reunions ? [{ href: "/admin/reunions", libelle: "Comptes rendus" }] : []),
    ...(droits ? [{ href: "/admin/droits", libelle: "Vos droits" }] : []),
    ...(pronos ? [{ href: "/pronos/admin", libelle: "Concours PRONOS" }] : []),
    ...(sondages ? [{ href: "/sondages/admin", libelle: "Sondages" }] : []),
    ...(kollex ? [{ href: "/kollex/admin", libelle: "Kollex" }] : []),
    { href: "/", libelle: "Accueil" },
  ];
  return (
    <CadreAdmin nom={session.tenant.name} branding={session.tenant.branding} liens={liens} fin={<RelancerVisite />}>
      {/* Visite guidée (migration 24) : à la première connexion, ou relancée par l'admin. */}
      <VisiteAdmin etapes={etapesVisite({ mots: motsClient(session.tenant.kind), pronos: Boolean(pronos) })} aFaire={aFaire} />
      {children}
    </CadreAdmin>
  );
}
