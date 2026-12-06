import { Suspense } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { seDeconnecter } from "@/app/actions";
import { CompteSansAcces } from "@/components/compte-sans-acces";
import { EcranCse, classeBouton, classeBoutonDiscret, classeBoutonSecondaire } from "@/components/ecran-cse";
import { roleLabel } from "@/lib/auth-rules";
import { tuilesDuCse } from "@/lib/modules";
import { getSession } from "@/lib/session";

// Style commun des tuiles (page du HUB ou site externe).
const classeTuile =
  "flex aspect-square items-center justify-center rounded-kl-panel border-2 border-transparent bg-kl-surface p-4 text-center font-display text-xl font-bold transition-colors hover:border-kl-accent hover:bg-kl-surface-2 focus-visible:border-kl-accent";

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
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding} panneau={false}>
      <h1 className="sr-only" data-cse={session.subdomain}>{session.tenant.name}</h1>
      {session.kind === "ok" ? (
        <section className="flex flex-col gap-4">
          <p className="text-kl-text-2" data-testid="connecte">
            Connecté : <strong>{session.membership.display_name}</strong> ({roleLabel(session.membership.role)})
          </p>
          {tuiles.length > 0 ? (
            <nav aria-label="Modules" className="grid grid-cols-2 gap-3" data-testid="modules">
              {tuiles.map((t) =>
                t.externe ? (
                  // Module hébergé ailleurs (Kollex) : nouvel onglet, sans transmettre l'onglet ni l'adresse d'origine.
                  <a
                    key={t.code}
                    href={t.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="tuile-module"
                    className={`${classeTuile} gap-2`}
                  >
                    {t.nom}
                    <ExternalLink aria-hidden className="size-4 shrink-0 text-kl-text-2" />
                    <span className="sr-only"> (nouvel onglet)</span>
                  </a>
                ) : (
                  <Link key={t.code} href={t.href} data-testid="tuile-module" className={classeTuile}>
                    {t.nom}
                  </Link>
                ),
              )}
            </nav>
          ) : null}
          {session.membership.role === "admin" ? (
            <Link href="/admin/invitations" className={classeBoutonSecondaire}>Administration</Link>
          ) : null}
          <form action={seDeconnecter}>
            <button type="submit" className={classeBoutonDiscret}>Me déconnecter</button>
          </form>
        </section>
      ) : session.kind === "wrong-org" ? (
        <div className="rounded-kl-panel bg-kl-surface p-5 sm:p-6">
          <CompteSansAcces />
        </div>
      ) : (
        <Link href="/connexion" className={classeBouton}>Se connecter</Link>
      )}
    </EcranCse>
  );
}
