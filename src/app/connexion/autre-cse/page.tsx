import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { EcranCse, Message } from "@/components/ecran-cse";
import { CompteAutreCse } from "@/components/compte-autre-cse";
import { getSession } from "@/lib/session";
import { normalizeCse } from "@/lib/tenant";
import { getTenantOrg } from "@/lib/tenant-server";

export const metadata: Metadata = { title: "Connexion" };

// Après une connexion avec le compte d'un autre CSE : la session a déjà été fermée
// sur ce sous-domaine. Le paramètre s'appelle « compte » (pas « cse », réservé au
// choix du CSE en dev). Seul un sous-domaine valide est accepté ; le nom est relu en base.
async function AutreCse({ searchParams }: PageProps<"/connexion/autre-cse">) {
  const session = await getSession();
  if (!session) notFound();
  const p = await searchParams;
  const sub = normalizeCse(typeof p.compte === "string" ? p.compte : null);
  const myOrg = sub && sub !== session.subdomain ? await getTenantOrg(sub) : null;

  return (
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding}>
      {myOrg ? (
        <CompteAutreCse myOrg={myOrg} deconnecter={session.kind !== "anonymous"} />
      ) : (
        <Message>Connexion impossible avec ce compte. Contactez votre CSE.</Message>
      )}
    </EcranCse>
  );
}

export default function Page(props: PageProps<"/connexion/autre-cse">) {
  return (
    <Suspense fallback={<p className="p-6 text-center text-sm text-muted-foreground">Chargement…</p>}>
      <AutreCse {...props} />
    </Suspense>
  );
}
