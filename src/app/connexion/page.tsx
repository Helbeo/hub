import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { EcranCse, Message, classeBouton, classeBoutonDiscret, classeChamp, classeLibelle, classeTitre } from "@/components/ecran-cse";
import { CompteSansAcces } from "@/components/compte-sans-acces";
import { INVITATION_COOKIE, normalizeInvitationCode, textesAdhesion } from "@/lib/adhesion";
import { motsClient, type Mots } from "@/lib/clients-regles";
import { LOGIN_EMAIL_COOKIE, normalizeEmail } from "@/lib/auth-rules";
import { getSession } from "@/lib/session";
import { changerAdresse, demanderConnexion, validerCode } from "./actions";
import { EcranChargement } from "@/components/squelette";

export const metadata: Metadata = { title: "Connexion" };

// Mots du type de client (migration 22) : « votre CSE » / « votre entreprise ».
const erreurs = (m: Mots): Record<string, string> => ({
  email: "Adresse e-mail invalide.",
  code: "Code incorrect ou expiré. Vérifiez le dernier e-mail reçu.",
  expire: "La demande a expiré. Saisissez à nouveau votre adresse.",
  essais: "Trop de codes ou de liens incorrects. Réessayez dans une heure avec le dernier e-mail reçu.",
  "sans-cse": `Connexion impossible avec ce compte. Contactez ${m.votre}.`,
  invitation: `Lien d'invitation invalide. Vérifiez le lien reçu de ${m.votre}.`,
  ...textesAdhesion(m),
});

// Page de connexion unique de la plateforme, sur le sous-domaine du CSE (T4).
async function Connexion({ searchParams }: PageProps<"/connexion">) {
  const session = await getSession();
  if (!session) notFound();
  if (session.kind === "ok") redirect("/");

  const p = await searchParams;
  const mots = motsClient(session.tenant.kind);
  const erreur = typeof p.erreur === "string" ? erreurs(mots)[p.erreur] : undefined;
  const store = await cookies();
  const email = normalizeEmail(store.get(LOGIN_EMAIL_COOKIE)?.value);
  const invitation = normalizeInvitationCode(store.get(INVITATION_COOKIE)?.value) !== null;
  const etapeCode = p.etape === "code" && email !== null;

  return (
    <EcranCse nom={session.tenant.name} branding={session.tenant.branding}>
      {session.kind === "wrong-org" ? (
        <CompteSansAcces mots={mots} />
      ) : (
        <section className="flex flex-col gap-4">
          <h1 className={classeTitre}>Connexion</h1>
          {erreur ? <Message type="erreur">{erreur}</Message> : null}
          {invitation && !etapeCode ? (
            <Message>Invitation reçue : saisissez votre adresse e-mail pour continuer.</Message>
          ) : null}

          {etapeCode ? (
            <>
              <Message>
                Si un compte existe pour cette adresse, un e-mail vient d&apos;être envoyé. Ouvrez le lien qu&apos;il
                contient, ou saisissez le code à 8 chiffres ci-dessous.
              </Message>
              <form action={validerCode} className="flex flex-col gap-2.5">
                <label htmlFor="code" className={classeLibelle}>Code reçu par e-mail</label>
                <input id="code" name="code" className={`${classeChamp} text-center text-xl tracking-[0.4em]`}
                  inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,9}" maxLength={9} required autoFocus />
                <button type="submit" className={classeBouton}>Me connecter</button>
              </form>
              <form action={changerAdresse}>
                <button type="submit" className={classeBoutonDiscret}>Utiliser une autre adresse</button>
              </form>
            </>
          ) : (
            <form action={demanderConnexion} className="flex flex-col gap-2.5">
              <label htmlFor="email" className={classeLibelle}>Adresse e-mail</label>
              <input id="email" name="email" type="email" autoComplete="email" required className={classeChamp}
                placeholder="prenom.nom@entreprise.fr" />
              <button type="submit" className={classeBouton}>Recevoir un lien de connexion</button>
            </form>
          )}
        </section>
      )}
    </EcranCse>
  );
}

export default function Page(props: PageProps<"/connexion">) {
  return (
    <Suspense fallback={<EcranChargement ecran="cse" forme="formulaire" />}>
      <Connexion {...props} />
    </Suspense>
  );
}
