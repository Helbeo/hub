import { Suspense } from "react";
import Link from "next/link";
import { LayoutGrid } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { BandeauHub, EcranHub } from "@/components/accueil/ecran-hub";
import { BandeauAnnonce } from "@/components/accueil/bandeau-annonce";
import { CarteApplication } from "@/components/accueil/carte-application";
import { EvenementsCse } from "@/components/accueil/evenements-cse";
import { AvantagesCse } from "@/components/accueil/avantages-cse";
import { VotreCse } from "@/components/accueil/votre-cse";
import { prochaineElectionDuCse } from "@/lib/elus";
import { dateCourte } from "@/lib/elections-regles";
import { avantagesAccueil } from "@/lib/avantages";
import { CompteSansAcces } from "@/components/compte-sans-acces";
import { classeBouton } from "@/components/ecran-cse";
import { annonceDuCse } from "@/lib/annonce";
import { evenementsAccueil } from "@/lib/evenements";
import { getModuleSession, rubriquesOfficiellesDuCse, tuilesDuCse } from "@/lib/modules";
import { getSession } from "@/lib/session";
import { majuscule, motsClient } from "@/lib/clients-regles";
import { sessionSuperAdmin } from "@/lib/super-admin";
import { lienPlateforme } from "@/lib/liens-cse";
import { cn } from "@/lib/utils";
import { EcranChargement } from "@/components/squelette";
import { VisiteAdmin } from "@/components/admin/visite-admin";
import { visiteAFaire } from "@/lib/visite-admin";
import { etapesVisite } from "@/lib/visite-admin-regles";

// Page d'accueil d'un CSE (T6a, refonte D1) : la porte d'entrée de l'écosystème. Nom du CSE,
// qui est connecté, le message du CSE s'il y en a un, une carte par application active,
// ouverte en un clic, puis les avantages du CSE (migration 26, section à part des jeux, si la
// brique est activée), l'espace officiel « Votre CSE » (migration 31 : élus ; rubriques activées)
// et les événements à venir du CSE (migration 20).
// Le proxy a déjà vérifié que le CSE existe (sinon : 404 « CSE introuvable »).
export default function Accueil() {
  return (
    <Suspense fallback={<EcranChargement ecran="accueil" />}>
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

  const nom = session.tenant.name;
  // Textes selon le type du client (migration 22) : « CSE » ou « entreprise ».
  const mots = motsClient(session.tenant.kind);

  // Compte d'un autre CSE (T6d) : encadré neutre, sans rien de l'autre CSE.
  if (session.kind === "wrong-org") {
    return (
      <EcranHub branding={session.tenant.branding} type={session.tenant.kind}>
        <h1 className="sr-only" data-cse={session.subdomain}>{nom}</h1>
        <div className="mx-auto w-full max-w-md rounded-hub-card border border-hub-line bg-hub-surface p-6 shadow-hub">
          <CompteSansAcces mots={mots} />
        </div>
      </EcranHub>
    );
  }

  // Visiteur : nom du CSE et accès à la connexion (page unique de la plateforme).
  if (session.kind !== "ok") {
    return (
      <EcranHub branding={session.tenant.branding} type={session.tenant.kind}>
        <BandeauHub titre={nom} cse={session.subdomain} texte={`Connectez-vous avec votre adresse e-mail pour retrouver les applications de ${mots.votre}.`}>
          <Link href="/connexion" className={cn(classeBouton, "mt-3 sm:w-auto sm:self-start sm:px-8")}>Se connecter</Link>
        </BandeauHub>
      </EcranHub>
    );
  }

  // Membre : message du CSE (migration 21), modules actifs du CSE (T6a), avantages (migration
  // 26, brique activée) et événements à venir (migration 20), lus seulement pour un membre de ce CSE.
  const [tuiles, rubriques, election, annonce, avantages, evenements, plateforme, aFaire] = await Promise.all([
    tuilesDuCse(),
    rubriquesOfficiellesDuCse(),
    // Prochaines élections (migration 32) : sur la carte « Vos élus », si la rubrique est active.
    getModuleSession("elus").then((s) => (s ? prochaineElectionDuCse(s) : null)),
    annonceDuCse(),
    getModuleSession("avantages").then((s) => (s ? avantagesAccueil(s) : null)),
    evenementsAccueil(session),
    sessionSuperAdmin(session).then((oui) => (oui ? lienPlateforme() : null)),
    visiteAFaire(),
  ]);
  const { display_name, role } = session.membership;
  const admin = role === "admin";

  return (
    <EcranHub branding={session.tenant.branding} type={session.tenant.kind} compte={{ nom: display_name, role, admin, lienPlateforme: plateforme }}>
      {/* Admin : visite guidée de l'administration à sa première connexion (migration 24). */}
      {admin ? <VisiteAdmin etapes={etapesVisite({ mots, pronos: tuiles.some((t) => t.code === "pronos") })} aFaire={aFaire} /> : null}
      <BandeauHub titre={nom} cse={session.subdomain} texte={`Bonjour ${display_name.trim().split(/\s+/)[0]}, retrouvez ici toutes vos applications, en un clic.`} />
      {/* Message de l'admin du CSE : seulement s'il y en a un. */}
      {annonce ? <BandeauAnnonce message={annonce.message} publieLe={annonce.updated_at} titre={`Message ${mots.du}`} /> : null}
      <section aria-labelledby="titre-applications" className="flex flex-col gap-4">
        <div className="flex items-baseline gap-3">
          <h2 id="titre-applications" className="font-display text-[22px] leading-[1.2] font-bold text-hub-text">Vos applications</h2>
          {tuiles.length > 0 ? (
            <span className="rounded-kl-pill bg-hub-surface-2 px-2.5 py-0.5 text-xs font-medium text-hub-text-2">{tuiles.length}</span>
          ) : null}
        </div>
        {tuiles.length > 0 ? (
          <nav aria-label="Applications" className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3" data-testid="modules">
            {tuiles.map((t, i) => (
              <CarteApplication key={t.code} tuile={t} rang={i} />
            ))}
          </nav>
        ) : (
          <div className="flex items-center gap-4 rounded-hub-card border border-dashed border-hub-line-strong bg-hub-surface p-5 text-sm text-hub-text-2">
            <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-hub-surface-2 text-hub-muted">
              <LayoutGrid className="size-5" />
            </span>
            Aucune application n&apos;est encore ouverte pour {mots.votre}. Elles apparaîtront ici dès leur ouverture.
          </div>
        )}
      </section>
      {/* Mes avantages : section à part des jeux, seulement si la brique est activée. */}
      {avantages ? <AvantagesCse derniers={avantages.derniers} total={avantages.total} titre="Mes avantages" admin={admin} /> : null}
      {/* Votre CSE : espace officiel (élus…), seulement si une de ses rubriques est activée. */}
      <VotreCse
        rubriques={rubriques}
        titre={majuscule(mots.votre)}
        notes={election ? { elus: `Élections le ${dateCourte(election.first_round)}` } : {}}
      />
      <EvenementsCse evenements={evenements} />
    </EcranHub>
  );
}
