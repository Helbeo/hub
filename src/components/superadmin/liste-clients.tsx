"use client";

// Clients de l'espace super-admin (migration 22) : une ligne par client (nom, adresse, type) ;
// au clic, ses détails (un seul client ouvert à la fois) : adresse de ses admins (migration 45),
// membres, modules ouverts (interrupteurs), lien de connexion, nouvelle invitation admin et
// suppression (migration 25 : confirmation en saisissant à nouveau son adresse).
import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { enregistrerModules, reinviterAdmin, supprimerClient, type ResultatInvitation, type ResultatModules, type ResultatSuppression } from "@/app/plateforme/actions";
import { Lien, classePetitBouton, classePetitBoutonDanger } from "@/components/admin/commun";
import { ChoixModules, Interrupteur } from "@/components/superadmin/choix-modules";
import { buttonVariants } from "@/components/ui/button";
import { classeChamp, classeLibelle } from "@/components/ecran-cse";
import { libelleType, type TypeClient } from "@/lib/clients-regles";
import { DOMAINE_KOLLEX_FR } from "@/lib/kollex-regles";
import type { ModuleCatalogue } from "@/lib/super-admin";
import { cn } from "@/lib/utils";

export type ClientAffiche = {
  id: string;
  type: TypeClient;
  nom: string;
  sousDomaine: string;
  couleur: string | null;
  domaines: string[];
  codesModules: string[];
  membres: number;
  admins: number;
  emailsAdmins: string[];
  creeLe: string;
  invitation: { email: string; expireLe: string } | null;
  lienAccueil: string | null;
  lienConnexion: string | null;
};

type ActionSuppression = (formData: FormData) => void;

export function ListeClients({ clients, catalogue, kollexAuto = false }: { clients: ClientAffiche[]; catalogue: ModuleCatalogue[]; kollexAuto?: boolean }) {
  // État de la suppression gardé ici : la carte du client supprimé disparaît, le message reste.
  const [suppression, supprimer, enCours] = useActionState<ResultatSuppression, FormData>(supprimerClient, null);
  const [ouvert, setOuvert] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-4">
      {suppression?.ok ? <p role="status" className="rounded-kl-panel bg-kl-surface p-4 text-sm text-kl-text" data-testid="client-supprime">{suppression.message}</p> : null}
      {clients.length === 0 ? (
        <p className="rounded-kl-panel bg-kl-surface p-5 text-sm text-kl-text-2">Aucun client pour le moment.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-kl-line overflow-hidden rounded-kl-panel bg-kl-surface">
          {clients.map((c) => (
            <LigneClient key={c.id} client={c} ouvert={ouvert === c.id} basculer={() => setOuvert((o) => (o === c.id ? null : c.id))}>
              <Details client={c} catalogue={catalogue} supprimer={supprimer} enCours={enCours} kollexAuto={kollexAuto}
                erreur={suppression && !suppression.ok && suppression.sousDomaine === c.sousDomaine ? suppression.erreur : null} />
            </LigneClient>
          ))}
        </ul>
      )}
    </div>
  );
}

function LigneClient({ client: c, ouvert, basculer, children }: { client: ClientAffiche; ouvert: boolean; basculer: () => void; children: ReactNode }) {
  const id = `details-${c.sousDomaine}`;
  return (
    <li data-testid="client" data-sous-domaine={c.sousDomaine}>
      <button
        type="button"
        onClick={basculer}
        aria-expanded={ouvert}
        aria-controls={id}
        className={cn(
          "flex min-h-16 w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors outline-none hover:bg-kl-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-kl-focus sm:px-5",
          ouvert && "bg-kl-surface-2",
        )}
      >
        <span aria-hidden className="size-4 shrink-0 rounded-full border border-kl-line" style={{ background: c.couleur ?? "transparent" }} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-display text-[17px] leading-[1.3] font-bold text-kl-text">{c.nom}</span>
          <span className="text-sm font-normal text-kl-text-2">
            {c.sousDomaine} · {c.membres}{"\u00a0"}membre{c.membres > 1 ? "s" : ""} · {c.codesModules.length}{"\u00a0"}module{c.codesModules.length > 1 ? "s" : ""}
          </span>
        </span>
        <span className="shrink-0 rounded-kl-pill border border-kl-line bg-kl-surface px-2.5 py-0.5 text-xs font-semibold text-kl-text-2" data-testid="type-client">
          {libelleType(c.type)}
        </span>
        <ChevronDown aria-hidden className={cn("size-5 shrink-0 text-kl-muted transition-transform duration-200 motion-reduce:transition-none", ouvert && "rotate-180")} />
      </button>
      <div id={id} hidden={!ouvert}>{ouvert ? children : null}</div>
    </li>
  );
}

function Details({ client: c, catalogue, supprimer, enCours, erreur, kollexAuto }: { client: ClientAffiche; catalogue: ModuleCatalogue[]; supprimer: ActionSuppression; enCours: boolean; erreur: string | null; kollexAuto: boolean }) {
  return (
    <div className="flex flex-col gap-5 border-t border-kl-line px-4 py-5 sm:px-5" data-testid="details-client">
      <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
        <Info terme={c.emailsAdmins.length > 1 ? "Admins" : "Admin"} testId="admins-client"><Admins client={c} /></Info>
        <Info terme="Membres" testId="membres-client">{`${c.membres} dont ${c.admins} admin${c.admins > 1 ? "s" : ""}`}</Info>
        <Info terme="Adresse">
          {c.lienAccueil ? <a href={c.lienAccueil} target="_blank" rel="noreferrer" className={classeLien}>{c.lienAccueil}</a> : c.sousDomaine}
        </Info>
        <Info terme="Domaines autorisés">{c.domaines.length > 0 ? c.domaines.map((d) => `@${d}`).join(", ") : "Aucun (invitation seulement)"}</Info>
        <Info terme="Créé le">{c.creeLe}</Info>
      </dl>

      <Modules sousDomaine={c.sousDomaine} ouverts={c.codesModules} catalogue={catalogue} kollexAuto={kollexAuto} emailAdmin={c.emailsAdmins[0] ?? c.invitation?.email ?? ""} />

      <div className="flex flex-col gap-2 border-t border-kl-line pt-5">
        <p className={classeLibelle}>Page de connexion à transmettre</p>
        {c.lienConnexion ? <Lien lien={c.lienConnexion} /> : <p className="text-sm text-kl-muted">Adresse indisponible.</p>}
        <Reinviter sousDomaine={c.sousDomaine} libelle={c.invitation || c.admins > 0 ? "Inviter un autre admin" : "Inviter le premier admin"} />
      </div>

      <Supprimer client={c} action={supprimer} enCours={enCours} erreur={erreur} kollexAuto={kollexAuto} />
    </div>
  );
}

/** Adresses des admins en place, puis l'invitation admin en cours s'il y en a une. */
function Admins({ client: c }: { client: ClientAffiche }) {
  return (
    <>
      {c.emailsAdmins.map((email) => (
        <a key={email} href={`mailto:${email}`} className={cn(classeLien, "block")} data-testid="email-admin">{email}</a>
      ))}
      {c.admins > 0 && c.emailsAdmins.length === 0 ? <span className="block">Adresse indisponible pour le moment.</span> : null}
      {c.invitation ? (
        <span className="block" data-testid="invitation-admin">
          <span className="break-all">{c.invitation.email}</span>
          <span className="block text-kl-text-2">Invitation en cours, jusqu&apos;au {c.invitation.expireLe}</span>
        </span>
      ) : null}
      {c.admins === 0 && !c.invitation ? <span className="block">Aucun : invitez le premier admin ci-dessous.</span> : null}
    </>
  );
}

const classeLien = "break-all text-kl-text underline decoration-kl-line-strong underline-offset-4 hover:decoration-kl-text";

function Info({ terme, testId, children }: { terme: string; testId?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs font-medium tracking-[0.08em] text-kl-muted uppercase">{terme}</dt>
      <dd className="min-w-0 text-kl-text" data-testid={testId}>{children}</dd>
    </div>
  );
}

function Reinviter({ sousDomaine, libelle }: { sousDomaine: string; libelle: string }) {
  const [resultat, action, enCours] = useActionState<ResultatInvitation, FormData>(reinviterAdmin, null);
  const id = `email-admin-${sousDomaine}`;
  return (
    <details className="group">
      <summary className={cn(classePetitBouton, "w-fit cursor-pointer list-none")}>{libelle}</summary>
      <form action={action} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <input type="hidden" name="sous_domaine" value={sousDomaine} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor={id} className={classeLibelle}>Adresse e-mail de l&apos;admin</label>
          <input id={id} name="email_admin" type="email" required autoComplete="off" className={classeChamp} />
        </div>
        <button type="submit" disabled={enCours} className={classePetitBouton}>Créer l&apos;invitation</button>
      </form>
      <p className="mt-2 text-xs text-kl-muted">L&apos;invitation en cours est remplacée. Valable 30 jours.</p>
      {resultat && !resultat.ok ? <p role="alert" className="mt-2 text-sm text-kl-danger">{resultat.erreur}</p> : null}
      {resultat?.ok ? <p role="status" className="mt-2 text-sm">{resultat.message}</p> : null}
    </details>
  );
}

/** Modules ouverts au client (migration 43) ; son admin choisit ensuite lesquels afficher. */
function Modules({ sousDomaine, ouverts, catalogue, kollexAuto, emailAdmin }: { sousDomaine: string; ouverts: string[]; catalogue: ModuleCatalogue[]; kollexAuto: boolean; emailAdmin: string }) {
  const [resultat, action, enCours] = useActionState<ResultatModules, FormData>(enregistrerModules, null);
  const [choisis, setChoisis] = useState(ouverts);
  // Liste enregistrée changée : les interrupteurs reprennent ses valeurs.
  const enregistre = ouverts.join(",");
  const [reference, setReference] = useState(enregistre);
  if (enregistre !== reference) {
    setReference(enregistre);
    setChoisis(ouverts);
  }
  // Envoi par onSubmit et non par action={…} : React viderait le formulaire après l'envoi, et les
  // interrupteurs reprendraient à l'écran leur état d'avant alors que la liste enregistrée a changé.
  function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const donnees = new FormData(e.currentTarget);
    startTransition(() => action(donnees));
  }
  const modifies = catalogue.filter((m) => choisis.includes(m.code) !== ouverts.includes(m.code)).length;
  return (
    <form onSubmit={envoyer} className="flex flex-col gap-3 border-t border-kl-line pt-5">
      <input type="hidden" name="sous_domaine" value={sousDomaine} />
      <fieldset className="min-w-0">
        <legend className={cn(classeLibelle, "mb-2")}>Modules ouverts à ce client</legend>
        <ChoixModules catalogue={catalogue} choisis={choisis} changer={setChoisis} />
      </fieldset>
      {kollexAuto && choisis.includes("kollex") && !ouverts.includes("kollex") ? (
        <CreationKollex sousDomaine={sousDomaine} emailAdmin={emailAdmin} />
      ) : null}
      {modifies > 0 ? (
        <div className="flex flex-wrap items-center gap-2" data-testid="modules-modifies">
          <button type="submit" disabled={enCours} className={buttonVariants({ size: "sm" })}>
            {enCours ? "Enregistrement…" : "Enregistrer les modules"}
          </button>
          <button type="button" disabled={enCours} onClick={() => setChoisis(ouverts)} className={buttonVariants({ variant: "ghost", size: "sm" })}>Annuler</button>
          <span className="text-sm text-kl-text-2">{modifies} changement{modifies > 1 ? "s" : ""} à enregistrer</span>
        </div>
      ) : null}
      {resultat && !resultat.ok ? <p role="alert" className="text-sm text-kl-danger">{resultat.erreur}</p> : null}
      {resultat?.ok && modifies === 0 ? <p role="status" className="text-sm text-kl-text">{resultat.message}</p> : null}
      <p className="text-xs text-kl-muted">
        Un module retiré disparaît aussitôt chez le client ; ses données sont gardées. L&apos;admin du client peut masquer un module ouvert, jamais en ouvrir un.
      </p>
    </form>
  );
}

/** Kollex ouvert à un client existant : son CSE est créé dans Kollex, avec un premier admin (décision du 22/12/2026). */
function CreationKollex({ sousDomaine, emailAdmin }: { sousDomaine: string; emailAdmin: string }) {
  const [creer, setCreer] = useState(true);
  const id = `email-kollex-${sousDomaine}`;
  return (
    <div data-testid="creation-kollex" className="flex flex-col gap-2 rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-text-2">
      <label className="flex min-h-11 items-center gap-2 text-kl-text">
        <Interrupteur name="creer_kollex" value="1" checked={creer} onChange={(e) => setCreer(e.target.checked)} />
        <span className="min-w-0 break-words">Créer aussi son espace sur l&apos;ancien site Kollex ({sousDomaine}.{DOMAINE_KOLLEX_FR})</span>
      </label>
      {creer ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={id} className={classeLibelle}>Adresse e-mail de son admin dans Kollex</label>
          <input id={id} name="email_admin_kollex" type="email" required autoComplete="off" defaultValue={emailAdmin} className={classeChamp} />
          <p className="text-xs text-kl-muted">En général, l&apos;admin du client. Si l&apos;espace existe déjà, ses données sont gardées et cette personne en devient admin.</p>
        </div>
      ) : (
        <p className="text-xs text-kl-muted">Rien ne sera créé sur l&apos;ancien site. Kollex s&apos;ouvre normalement dans le HUB.</p>
      )}
    </div>
  );
}

/** Suppression : irréversible, confirmée en saisissant à nouveau l'adresse (sous-domaine) du client. */
function Supprimer({ client: c, action, enCours, erreur, kollexAuto }: { client: ClientAffiche; action: ActionSuppression; enCours: boolean; erreur: string | null; kollexAuto: boolean }) {
  const id = `confirmation-${c.sousDomaine}`;
  return (
    <details className="group border-t border-kl-line pt-5" open={erreur !== null || undefined}>
      <summary className={cn(classePetitBouton, "w-fit cursor-pointer list-none")}>Supprimer le client</summary>
      <form action={action} className="mt-3 flex flex-col gap-2">
        <p className="text-sm text-kl-text-2">
          Tout sera effacé, sans retour possible : le client, ses données (modules, événements, PRONOS, JARGO…) et les comptes de
          ses {c.membres} membre{c.membres > 1 ? "s" : ""}.
          {kollexAuto ? ` Dans Kollex aussi : le CSE ${c.sousDomaine}.kollex.fr, ses joueurs et leurs collections.` : null}
        </p>
        <input type="hidden" name="sous_domaine" value={c.sousDomaine} />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <label htmlFor={id} className={classeLibelle}>Pour confirmer, saisissez « {c.sousDomaine} »</label>
            <input id={id} name="confirmation" required autoComplete="off" spellCheck={false} className={classeChamp} />
          </div>
          <button type="submit" disabled={enCours} className={classePetitBoutonDanger}>Supprimer définitivement</button>
        </div>
      </form>
      {erreur ? <p role="alert" className="mt-2 text-sm text-kl-danger">{erreur}</p> : null}
    </details>
  );
}
