import { seDeconnecter } from "@/app/actions";
import { classeBoutonSecondaire } from "@/components/ecran-cse";

/**
 * Session ouverte avec un compte d'un autre CSE (T6d) : message neutre, qui ne nomme
 * pas l'autre CSE et ne dit pas qu'il existe, puis déconnexion sur ce sous-domaine.
 * La connexion elle-même refuse déjà ce cas (terminerConnexion) : filet de sécurité.
 */
export function CompteSansAcces() {
  return (
    <section className="flex flex-col gap-4" data-testid="sans-acces">
      <h1 className="text-2xl font-bold tracking-tight">Ce compte n&apos;a pas accès à ce CSE.</h1>
      <form action={seDeconnecter}>
        <button type="submit" className={classeBoutonSecondaire}>Me déconnecter</button>
      </form>
    </section>
  );
}
