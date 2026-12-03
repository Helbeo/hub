import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PRODUIT } from "@/lib/produit";
import { getTenantOrg, getTenantSubdomain } from "@/lib/tenant-server";

// Page d'accueil d'un CSE : affiche le nom du CSE résolu par le proxy.
// Le proxy a déjà vérifié que le CSE existe (sinon : 404 « CSE introuvable »).
export default function Accueil() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-sm uppercase tracking-widest text-muted-foreground">{PRODUIT}</p>
      <Suspense fallback={<h1 className="text-4xl font-bold tracking-tight opacity-0">…</h1>}>
        <NomDuCse />
      </Suspense>
    </main>
  );
}

async function NomDuCse() {
  const subdomain = await getTenantSubdomain();
  const org = subdomain ? await getTenantOrg(subdomain) : null;
  // Filet de sécurité (CSE supprimé pendant les 60 s de cache du proxy, par exemple).
  if (!org) notFound();
  return (
    <h1 className="text-4xl font-bold tracking-tight" data-cse={org.subdomain}>
      {org.name}
    </h1>
  );
}
