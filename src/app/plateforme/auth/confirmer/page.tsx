import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EcranCse, Message, classeBouton, classeBoutonSecondaire, classeTitre } from "@/components/ecran-cse";
import { EcranChargement } from "@/components/squelette";
import { normalizeTokenHash } from "@/lib/auth-rules";
import { exigerPlateforme } from "@/lib/super-admin";
import { confirmerConnexionPlateforme } from "../../connexion/actions";

export const metadata: Metadata = { title: "Connexion — plateforme", referrer: "no-referrer" };

// Lien de l'e-mail sur admin.<domaine>. L'ouvrir (GET) ne consomme rien ; seul le clic (POST) connecte.
async function Confirmer({ searchParams }: PageProps<"/plateforme/auth/confirmer">) {
  await exigerPlateforme();
  const p = await searchParams;
  const tokenHash = p.type === "email" ? normalizeTokenHash(p.token_hash) : null;
  const invalide = p.erreur === "lien" || !tokenHash;

  return (
    <EcranCse nom="Espace super-admin" branding={{}}>
      <section className="flex flex-col gap-4">
        <h1 className={classeTitre}>Connexion</h1>
        {invalide ? (
          <>
            <Message type="erreur">Ce lien n&apos;est plus valable (déjà utilisé ou expiré). Demandez un nouveau lien.</Message>
            <Link href="/connexion" className={classeBoutonSecondaire}>Retour à la connexion</Link>
          </>
        ) : (
          <form action={confirmerConnexionPlateforme} className="flex flex-col gap-2.5">
            <input type="hidden" name="token_hash" value={tokenHash} />
            <p className="text-sm text-muted-foreground">Pour terminer la connexion à l&apos;espace super-admin, cliquez sur le bouton.</p>
            <button type="submit" className={classeBouton}>Me connecter</button>
          </form>
        )}
      </section>
    </EcranCse>
  );
}

export default function Page(props: PageProps<"/plateforme/auth/confirmer">) {
  return (
    <Suspense fallback={<EcranChargement ecran="cse" forme="formulaire" />}>
      <Confirmer {...props} />
    </Suspense>
  );
}
