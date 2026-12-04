import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { seDeconnecter } from "@/app/actions";
import { CompteAutreCse } from "@/components/compte-autre-cse";
import { EcranCse, classeBouton, classeBoutonSecondaire } from "@/components/ecran-cse";
import { roleLabel } from "@/lib/auth-rules";
import { tuilesDuCse } from "@/lib/modules";
import { getSession } from "@/lib/session";

// Page d'accueil d'un CSE : nom du CSE, qui est connecté, et les tuiles des modules actifs (T6a).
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
  // Compte vérifié sans CSE : il peut rejoindre celui-ci (T5b).
  if (session.kind === "no-org") redirect("/bienvenue");
  // Modules actifs du CSE (T6a) : lus seulement pour un membre de ce CSE.
  const tuiles = session.kind === "ok" ? await tuilesDuCse() : [];

  return (
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding}>
      <h1 className="sr-only" data-cse={session.subdomain}>{session.tenant.name}</h1>
      {session.kind === "ok" ? (
        <section className="flex flex-col gap-4">
          <p className="text-center" data-testid="connecte">
            Connecté : <strong>{session.membership.display_name}</strong> ({roleLabel(session.membership.role)})
          </p>
          {tuiles.length > 0 ? (
            <nav aria-label="Modules" className="grid grid-cols-2 gap-3" data-testid="modules">
              {tuiles.map((t) => (
                <Link
                  key={t.code}
                  href={t.href}
                  data-testid="tuile-module"
                  className="flex aspect-square items-center justify-center rounded-2xl border border-border bg-muted p-4 text-center text-lg font-semibold transition hover:border-[var(--cse)]"
                >
                  {t.nom}
                </Link>
              ))}
            </nav>
          ) : null}
          {session.membership.role === "admin" ? (
            <Link href="/admin/invitations" className={classeBouton}>Administration</Link>
          ) : null}
          <form action={seDeconnecter}>
            <button type="submit" className={classeBoutonSecondaire}>Me déconnecter</button>
          </form>
        </section>
      ) : session.kind === "wrong-org" ? (
        <CompteAutreCse myOrg={session.myOrg} />
      ) : (
        <Link href="/connexion" className={classeBouton}>Se connecter</Link>
      )}
    </EcranCse>
  );
}
