// admin.<domaine>/nouveau (migration 22, espace de la plateforme) : créer un client (CSE ou société) et ouvrir son
// accès : adresse, couleur, domaines e-mail, modules et invitation du premier admin, en
// une seule opération de la base (create_client, tout ou rien). Contenu produit après
// exigerSuperAdmin().
import { Suspense } from "react";
import { FormulaireClient } from "@/components/superadmin/formulaire-client";
import { classeTitre } from "@/components/ecran-cse";
import { Squelette } from "@/components/squelette";
import { readAppEnv } from "@/lib/tenant";
import { exigerSuperAdmin, lireCatalogueModules } from "@/lib/super-admin";
import { kollexConfigure } from "@/lib/supabase/kollex";

export default function PageNouveauClient() {
  return (
    <Suspense fallback={<Squelette forme="formulaire" />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  await exigerSuperAdmin();
  const modules = await lireCatalogueModules();
  const domaine = readAppEnv().rootDomain ?? null;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className={classeTitre}>Nouveau client</h1>
        <p className="text-sm text-kl-text-2">
          Le client reçoit son adresse, ses modules et une invitation pour son premier admin. Cet admin invite ensuite les salariés.
        </p>
      </div>
      <FormulaireClient modules={modules} domaine={domaine} kollexAuto={kollexConfigure()} />
    </>
  );
}
