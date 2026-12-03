import { seDeconnecter } from "@/app/actions";
import { classeBouton, classeBoutonSecondaire } from "@/components/ecran-cse";
import { orgLoginUrl, phraseAppartenance } from "@/lib/auth-rules";
import { isDevEnvironment, readAppEnv } from "@/lib/tenant";
import { getRequestOrigin } from "@/lib/tenant-server";

/**
 * « Votre compte appartient au CSE X » : lien vers la connexion de son CSE.
 * Avec `deconnecter`, propose aussi la déconnexion (session ouverte sur ce sous-domaine).
 */
export async function CompteAutreCse({ myOrg, deconnecter = true }: { myOrg: { name: string; subdomain: string }; deconnecter?: boolean }) {
  const origin = new URL(await getRequestOrigin());
  const env = readAppEnv();
  const lien = orgLoginUrl({
    subdomain: myOrg.subdomain,
    rootDomain: env.rootDomain,
    protocol: origin.protocol === "http:" ? "http:" : "https:",
    host: origin.host,
    dev: isDevEnvironment(env),
  });
  return (
    <section className="flex flex-col gap-4" data-testid="autre-cse">
      <h1 className="text-2xl font-bold tracking-tight">{phraseAppartenance(myOrg.name)}</h1>
      <p className="text-sm text-muted-foreground">Connectez-vous depuis l&apos;adresse de votre CSE.</p>
      {lien ? <a href={lien} className={classeBouton}>Aller sur l&apos;espace de {myOrg.name}</a> : null}
      {deconnecter ? (
        <form action={seDeconnecter}>
          <button type="submit" className={classeBoutonSecondaire}>Me déconnecter</button>
        </form>
      ) : null}
    </section>
  );
}
