// admin.<domaine>/ (migration 22, espace de la plateforme) : tous les clients du HUB, CSE et sociétés, avec leurs
// modules, leurs membres, et l'accès de leur premier admin (lien de connexion à
// transmettre, invitation en cours, nouvelle invitation). Contenu produit après
// exigerSuperAdmin() ; la liste vient de platform.list_clients (super-admins seulement).
import { Suspense } from "react";
import Link from "next/link";
import { ListeClients, type ClientAffiche } from "@/components/superadmin/liste-clients";
import { classeBouton, classeTitre } from "@/components/ecran-cse";
import { Squelette } from "@/components/squelette";
import { dateLongue } from "@/lib/invitations";
import { lienCse } from "@/lib/liens-cse";
import { exigerSuperAdmin, lireCatalogueModules, lireClients } from "@/lib/super-admin";
import { kollexConfigure } from "@/lib/supabase/kollex";
import { cn } from "@/lib/utils";

export default function PageClients() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  await exigerSuperAdmin();
  const [clients, catalogue] = await Promise.all([lireClients(), lireCatalogueModules()]);
  const nomsModules = new Map(catalogue.map((m) => [m.code, m.name]));

  const affiches: ClientAffiche[] = await Promise.all(
    clients.map(async (c) => ({
      id: c.id,
      type: c.kind,
      nom: c.name,
      sousDomaine: c.subdomain,
      couleur: typeof c.branding.couleur === "string" ? c.branding.couleur : null,
      domaines: c.email_domains,
      modules: c.modules.map((m) => nomsModules.get(m) ?? m),
      codesModules: c.modules,
      membres: c.members,
      admins: c.admins,
      creeLe: dateLongue(c.created_at),
      invitation: c.pending_admin_email && c.pending_admin_expires_at
        ? { email: c.pending_admin_email, expireLe: dateLongue(c.pending_admin_expires_at) }
        : null,
      lienAccueil: await lienCse(c.subdomain, "/"),
      lienConnexion: await lienCse(c.subdomain, "/connexion"),
    })),
  );

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className={classeTitre}>Clients</h1>
          <p className="text-sm text-kl-text-2">
            {affiches.length} client{affiches.length > 1 ? "s" : ""} : CSE et sociétés. Chaque client a son adresse, ses modules et ses membres.
          </p>
        </div>
        <Link href="/nouveau" className={cn(classeBouton, "sm:w-auto sm:px-6")}>Nouveau client</Link>
      </div>
      <ListeClients clients={affiches} catalogue={catalogue} kollexAuto={kollexConfigure()} />
    </>
  );
}
