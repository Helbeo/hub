import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { seDeconnecter } from "@/app/actions";
import { CompteAutreCse } from "@/components/compte-autre-cse";
import { EcranCse, Message, classeBouton, classeBoutonSecondaire, classeChamp } from "@/components/ecran-cse";
import { defaultDisplayName } from "@/lib/adhesion";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { rejoindreCse } from "./actions";

export const metadata: Metadata = { title: "Bienvenue" };

// Compte connecté, vérifié, sans CSE (T5b) : il peut rejoindre le CSE de l'adresse.
// Les contrôles sont faits par la base (join_org) au clic sur « Rejoindre ».
async function Bienvenue({ searchParams }: PageProps<"/bienvenue">) {
  const session = await getSession();
  if (!session) notFound();
  if (session.kind === "anonymous") redirect("/connexion");
  if (session.kind === "ok") redirect("/");

  const { data } = await (await createClient()).auth.getClaims();
  const email = typeof data?.claims?.email === "string" ? data.claims.email : "";
  const erreurNom = (await searchParams).erreur === "nom";

  return (
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding}>
      {session.kind === "wrong-org" ? (
        <CompteAutreCse myOrg={session.myOrg} />
      ) : (
        <section className="flex flex-col gap-4">
          <h1 className="text-2xl font-bold tracking-tight">Bienvenue</h1>
          <p className="text-sm text-muted-foreground">
            Vous êtes sur l&apos;espace de <strong>{session.tenant.name}</strong>. Choisissez le nom que verront les autres
            membres, puis rejoignez votre CSE.
          </p>
          {erreurNom ? (
            <Message type="erreur">Nom affiché invalide : 1 à 60 caractères, sans retour à la ligne.</Message>
          ) : null}
          <form action={rejoindreCse} className="flex flex-col gap-2.5">
            <label htmlFor="nom" className="text-sm font-medium">Nom affiché</label>
            <input id="nom" name="nom" className={classeChamp} defaultValue={defaultDisplayName(email)}
              maxLength={60} required autoComplete="name" />
            <button type="submit" className={classeBouton}>Rejoindre {session.tenant.name}</button>
          </form>
          <form action={seDeconnecter}>
            <button type="submit" className={classeBoutonSecondaire}>Me déconnecter</button>
          </form>
        </section>
      )}
    </EcranCse>
  );
}

export default function Page(props: PageProps<"/bienvenue">) {
  return (
    <Suspense fallback={<p className="p-6 text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Bienvenue {...props} />
    </Suspense>
  );
}
