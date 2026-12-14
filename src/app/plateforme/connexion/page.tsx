import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { EcranCse, Message, classeBouton, classeBoutonDiscret, classeChamp, classeLibelle, classeTitre } from "@/components/ecran-cse";
import { EcranChargement } from "@/components/squelette";
import { LOGIN_EMAIL_COOKIE, normalizeEmail } from "@/lib/auth-rules";
import { exigerPlateforme, getSuperAdminSession } from "@/lib/super-admin";
import { changerAdressePlateforme, demanderConnexionPlateforme, validerCodePlateforme } from "./actions";

export const metadata: Metadata = { title: "Connexion — plateforme" };

const ERREURS: Record<string, string> = {
  email: "Adresse e-mail invalide.",
  code: "Code incorrect ou expiré. Vérifiez le dernier e-mail reçu.",
  expire: "La demande a expiré. Saisissez à nouveau votre adresse.",
  essais: "Trop de codes ou de liens incorrects. Réessayez dans une heure avec le dernier e-mail reçu.",
};

// Connexion à l'espace de la plateforme (admin.<domaine>) : réservée aux super-admins,
// rattachée à aucun CSE. Mêmes écrans et mêmes messages que la connexion d'un CSE.
async function Connexion({ searchParams }: PageProps<"/plateforme/connexion">) {
  await exigerPlateforme();
  if (await getSuperAdminSession()) redirect("/");

  const p = await searchParams;
  const erreur = typeof p.erreur === "string" ? ERREURS[p.erreur] : undefined;
  const email = normalizeEmail((await cookies()).get(LOGIN_EMAIL_COOKIE)?.value);
  const etapeCode = p.etape === "code" && email !== null;

  return (
    <EcranCse nom="Espace super-admin" branding={{}}>
      <section className="flex flex-col gap-4">
        <h1 className={classeTitre}>Connexion</h1>
        {erreur ? <Message type="erreur">{erreur}</Message> : null}
        {etapeCode ? (
          <>
            <Message>
              Si un compte existe pour cette adresse, un e-mail vient d&apos;être envoyé. Ouvrez le lien qu&apos;il
              contient, ou saisissez le code à 6 chiffres ci-dessous.
            </Message>
            <form action={validerCodePlateforme} className="flex flex-col gap-2.5">
              <label htmlFor="code" className={classeLibelle}>Code reçu par e-mail</label>
              <input id="code" name="code" className={`${classeChamp} text-center text-xl tracking-[0.4em]`}
                inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus />
              <button type="submit" className={classeBouton}>Me connecter</button>
            </form>
            <form action={changerAdressePlateforme}>
              <button type="submit" className={classeBoutonDiscret}>Utiliser une autre adresse</button>
            </form>
          </>
        ) : (
          <form action={demanderConnexionPlateforme} className="flex flex-col gap-2.5">
            <label htmlFor="email" className={classeLibelle}>Adresse e-mail</label>
            <input id="email" name="email" type="email" autoComplete="email" required className={classeChamp} />
            <button type="submit" className={classeBouton}>Recevoir un lien de connexion</button>
          </form>
        )}
      </section>
    </EcranCse>
  );
}

export default function Page(props: PageProps<"/plateforme/connexion">) {
  return (
    <Suspense fallback={<EcranChargement ecran="cse" forme="formulaire" />}>
      <Connexion {...props} />
    </Suspense>
  );
}
