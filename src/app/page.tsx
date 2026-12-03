import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { seDeconnecter } from "@/app/actions";
import { CompteAutreCse } from "@/components/compte-autre-cse";
import { EcranCse, Message, classeBouton, classeBoutonSecondaire } from "@/components/ecran-cse";
import { roleLabel } from "@/lib/auth-rules";
import { getSession } from "@/lib/session";

// Page d'accueil d'un CSE : nom du CSE, et qui est connecté.
// Le proxy a déjà vérifié que le CSE existe (sinon : 404 « CSE introuvable »).
export default function Accueil() {
  return (
    <Suspense fallback={<p className="p-6 text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  const session = await getSession();
  // Filet de sécurité (CSE supprimé pendant les 60 s de cache du proxy, par exemple).
  if (!session) notFound();

  return (
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding}>
      <h1 className="sr-only" data-cse={session.subdomain}>{session.tenant.name}</h1>
      {session.kind === "ok" ? (
        <section className="flex flex-col gap-4">
          <p className="text-center" data-testid="connecte">
            Connecté : <strong>{session.membership.display_name}</strong> ({roleLabel(session.membership.role)})
          </p>
          <form action={seDeconnecter}>
            <button type="submit" className={classeBoutonSecondaire}>Me déconnecter</button>
          </form>
        </section>
      ) : session.kind === "wrong-org" ? (
        <CompteAutreCse myOrg={session.myOrg} />
      ) : session.kind === "no-org" ? (
        <section className="flex flex-col gap-4">
          <Message>Connexion impossible avec ce compte. Contactez votre CSE.</Message>
          <form action={seDeconnecter}>
            <button type="submit" className={classeBoutonSecondaire}>Me déconnecter</button>
          </form>
        </section>
      ) : (
        <Link href="/connexion" className={classeBouton}>Se connecter</Link>
      )}
    </EcranCse>
  );
}
