import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { EcranCse, Message, classeBouton, classeBoutonSecondaire, classeTitre } from "@/components/ecran-cse";
import { normalizeTokenHash } from "@/lib/auth-rules";
import { getSession } from "@/lib/session";
import { confirmerConnexion } from "./actions";
import { EcranChargement } from "@/components/squelette";

export const metadata: Metadata = { title: "Connexion", referrer: "no-referrer" };

// Lien de l'e-mail. L'ouvrir (GET) ne consomme RIEN : les filtres anti-phishing
// (Safe Links…) peuvent l'ouvrir sans effet. Seul le clic (POST) connecte.
async function Confirmer({ searchParams }: PageProps<"/auth/confirmer">) {
  const session = await getSession();
  if (!session) notFound();
  const p = await searchParams;
  const tokenHash = p.type === "email" ? normalizeTokenHash(p.token_hash) : null;
  const invalide = p.erreur === "lien" || !tokenHash;

  return (
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding}>
      <section className="flex flex-col gap-4">
        <h1 className={classeTitre}>Connexion</h1>
        {invalide ? (
          <>
            <Message type="erreur">Ce lien n&apos;est plus valable (déjà utilisé ou expiré). Demandez un nouveau lien.</Message>
            <Link href="/connexion" className={classeBoutonSecondaire}>Retour à la connexion</Link>
          </>
        ) : (
          <form action={confirmerConnexion} className="flex flex-col gap-2.5">
            <input type="hidden" name="token_hash" value={tokenHash} />
            <p className="text-sm text-muted-foreground">Pour terminer la connexion à {session.tenant.name}, cliquez sur le bouton.</p>
            <button type="submit" className={classeBouton}>Me connecter</button>
          </form>
        )}
      </section>
    </EcranCse>
  );
}

export default function Page(props: PageProps<"/auth/confirmer">) {
  return (
    <Suspense fallback={<EcranChargement ecran="cse" forme="formulaire" />}>
      <Confirmer {...props} />
    </Suspense>
  );
}
