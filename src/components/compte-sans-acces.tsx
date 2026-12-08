import { seDeconnecter } from "@/app/actions";
import { classeBoutonDiscret } from "@/components/ecran-cse";
import { motsClient, type Mots } from "@/lib/clients-regles";

/**
 * Session ouverte avec un compte d'un autre CSE (T6d) : message neutre, qui ne nomme
 * pas l'autre CSE et ne dit pas qu'il existe, puis déconnexion sur ce sous-domaine.
 * La connexion elle-même refuse déjà ce cas (terminerConnexion) : filet de sécurité.
 */
export function CompteSansAcces({ mots = motsClient("cse") }: { mots?: Mots }) {
  return (
    <section className="flex flex-col gap-4" data-testid="sans-acces">
      <h1 className="font-display text-[22px] leading-[1.2] font-bold text-kl-text sm:text-[26px]">Ce compte n&apos;a pas accès à {mots.ce}.</h1>
      <form action={seDeconnecter}>
        <button type="submit" className={classeBoutonDiscret}>Me déconnecter</button>
      </form>
    </section>
  );
}
