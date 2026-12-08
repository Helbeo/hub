import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { seDeconnecter } from "@/app/actions";
import { CompteSansAcces } from "@/components/compte-sans-acces";
import { EcranCse, Message, classeBouton, classeBoutonDiscret, classeChamp, classeLibelle, classeTitre } from "@/components/ecran-cse";
import { defaultDisplayName } from "@/lib/adhesion";
import { motsClient } from "@/lib/clients-regles";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { rejoindreCse } from "./actions";
import { EcranChargement } from "@/components/squelette";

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
  const mots = motsClient(session.tenant.kind);

  return (
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding}>
      {session.kind === "wrong-org" ? (
        <CompteSansAcces mots={mots} />
      ) : (
        <section className="flex flex-col gap-4">
          <h1 className={classeTitre}>Bienvenue</h1>
          <p className="text-sm text-muted-foreground">
            Vous êtes sur l&apos;espace de <strong>{session.tenant.name}</strong>. Choisissez le nom que verront les autres
            membres, puis rejoignez {mots.votre}.
          </p>
          {erreurNom ? (
            <Message type="erreur">Nom affiché invalide : 1 à 60 caractères, sans retour à la ligne.</Message>
          ) : null}
          <form action={rejoindreCse} className="flex flex-col gap-2.5">
            <label htmlFor="nom" className={classeLibelle}>Nom affiché</label>
            <input id="nom" name="nom" className={classeChamp} defaultValue={defaultDisplayName(email)}
              maxLength={60} required autoComplete="name" />
            <button type="submit" className={classeBouton}>Rejoindre {session.tenant.name}</button>
          </form>
          <form action={seDeconnecter}>
            <button type="submit" className={classeBoutonDiscret}>Me déconnecter</button>
          </form>
        </section>
      )}
    </EcranCse>
  );
}

export default function Page(props: PageProps<"/bienvenue">) {
  return (
    <Suspense fallback={<EcranChargement ecran="cse" forme="formulaire" />}>
      <Bienvenue {...props} />
    </Suspense>
  );
}
