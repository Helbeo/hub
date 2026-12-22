"use client";

// Liste des clients de l'espace super-admin (migration 22) : une carte par client
// (type, nom, adresse, modules, membres), accès du premier admin (lien de connexion,
// invitation en cours), formulaire « Nouvelle invitation admin » et suppression du
// client (migration 25 : confirmation en saisissant à nouveau son adresse).
import { startTransition, useActionState, useState, type FormEvent } from "react";
import { enregistrerModules, reinviterAdmin, supprimerClient, type ResultatInvitation, type ResultatModules, type ResultatSuppression } from "@/app/plateforme/actions";
import { Lien, classePetitBouton, classePetitBoutonDanger } from "@/components/admin/commun";
import { classeChamp, classeLibelle } from "@/components/ecran-cse";
import { libelleType, type TypeClient } from "@/lib/clients-regles";
import { MODULES_EXTERNES } from "@/lib/modules-regles";
import type { ModuleCatalogue } from "@/lib/super-admin";
import { cn } from "@/lib/utils";

export type ClientAffiche = {
  id: string;
  type: TypeClient;
  nom: string;
  sousDomaine: string;
  couleur: string | null;
  domaines: string[];
  modules: string[];
  codesModules: string[];
  membres: number;
  admins: number;
  creeLe: string;
  invitation: { email: string; expireLe: string } | null;
  lienAccueil: string | null;
  lienConnexion: string | null;
};

type ActionSuppression = (formData: FormData) => void;

export function ListeClients({ clients, catalogue, kollexAuto = false }: { clients: ClientAffiche[]; catalogue: ModuleCatalogue[]; kollexAuto?: boolean }) {
  // État de la suppression gardé ici : la carte du client supprimé disparaît, le message reste.
  const [suppression, supprimer, enCours] = useActionState<ResultatSuppression, FormData>(supprimerClient, null);
  return (
    <div className="flex flex-col gap-4">
      {suppression?.ok ? <p role="status" className="rounded-kl-panel bg-kl-surface p-4 text-sm text-kl-text" data-testid="client-supprime">{suppression.message}</p> : null}
      {clients.length === 0 ? (
        <p className="rounded-kl-panel bg-kl-surface p-5 text-sm text-kl-text-2">Aucun client pour le moment.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {clients.map((c) => (
            <CarteClient key={c.id} client={c} catalogue={catalogue} supprimer={supprimer} enCours={enCours} kollexAuto={kollexAuto}
              erreur={suppression && !suppression.ok && suppression.sousDomaine === c.sousDomaine ? suppression.erreur : null} />
          ))}
        </ul>
      )}
    </div>
  );
}

function CarteClient({ client: c, catalogue, supprimer, enCours, erreur, kollexAuto }: { client: ClientAffiche; catalogue: ModuleCatalogue[]; supprimer: ActionSuppression; enCours: boolean; erreur: string | null; kollexAuto: boolean }) {
  return (
    <li className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="client" data-sous-domaine={c.sousDomaine}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden className="size-4 shrink-0 rounded-full border border-kl-line" style={{ background: c.couleur ?? "transparent" }} />
          <div className="flex min-w-0 flex-col">
            <h2 className="truncate font-display text-[20px] leading-[1.2] font-bold text-kl-text">{c.nom}</h2>
            <p className="text-sm text-kl-muted">{c.lienAccueil ?? c.sousDomaine}</p>
          </div>
        </div>
        <span className="rounded-kl-pill bg-kl-surface-2 px-2.5 py-0.5 text-xs font-semibold text-kl-text-2" data-testid="type-client">
          {libelleType(c.type)}
        </span>
      </div>

      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <Info terme="Modules" valeur={c.modules.length > 0 ? c.modules.join(", ") : "Aucun"} testId="modules-client" />
        <Info terme="Membres" valeur={`${c.membres} dont ${c.admins} admin${c.admins > 1 ? "s" : ""}`} testId="membres-client" />
        <Info terme="Domaines autorisés" valeur={c.domaines.length > 0 ? c.domaines.map((d) => `@${d}`).join(", ") : "Aucun (invitation seulement)"} />
        <Info terme="Créé le" valeur={c.creeLe} />
      </dl>

      <Modules sousDomaine={c.sousDomaine} ouverts={c.codesModules} catalogue={catalogue} kollexAuto={kollexAuto} emailInvite={c.invitation?.email ?? ""} />

      <div className="flex flex-col gap-2 border-t border-kl-line pt-4">
        <p className="text-sm font-medium text-kl-text-2">Page de connexion à transmettre</p>
        {c.lienConnexion ? <Lien lien={c.lienConnexion} /> : <p className="text-sm text-kl-muted">Adresse indisponible.</p>}
        <p className="text-sm text-kl-text-2" data-testid="invitation-admin">
          {c.invitation
            ? `Invitation admin en cours : ${c.invitation.email}, jusqu'au ${c.invitation.expireLe}.`
            : c.admins > 0
              ? "Le client a son admin."
              : "Aucun admin et aucune invitation en cours : invitez le premier admin."}
        </p>
        <Reinviter sousDomaine={c.sousDomaine} libelle={c.invitation || c.admins > 0 ? "Inviter un autre admin" : "Inviter le premier admin"} />
      </div>

      <Supprimer client={c} action={supprimer} enCours={enCours} erreur={erreur} kollexAuto={kollexAuto} />
    </li>
  );
}

function Info({ terme, valeur, testId }: { terme: string; valeur: string; testId?: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs font-medium tracking-[0.08em] text-kl-muted uppercase">{terme}</dt>
      <dd className="text-kl-text" data-testid={testId}>{valeur}</dd>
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
function Modules({ sousDomaine, ouverts, catalogue, kollexAuto, emailInvite }: { sousDomaine: string; ouverts: string[]; catalogue: ModuleCatalogue[]; kollexAuto: boolean; emailInvite: string }) {
  const [resultat, action, enCours] = useActionState<ResultatModules, FormData>(enregistrerModules, null);
  const [choisis, setChoisis] = useState(ouverts);
  // Liste enregistrée changée : les cases reprennent ses valeurs.
  const enregistre = ouverts.join(",");
  const [reference, setReference] = useState(enregistre);
  if (enregistre !== reference) {
    setReference(enregistre);
    setChoisis(ouverts);
  }
  // Envoi par onSubmit et non par action={…} : React viderait le formulaire après l'envoi, et les
  // cases reprendraient à l'écran leur état d'avant alors que la liste enregistrée a changé.
  function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const donnees = new FormData(e.currentTarget);
    startTransition(() => action(donnees));
  }
  const inchange = choisis.length === ouverts.length && choisis.every((m) => ouverts.includes(m));
  return (
    <details className="group">
      <summary className={cn(classePetitBouton, "w-fit cursor-pointer list-none")}>Modifier les modules</summary>
      <form onSubmit={envoyer} className="mt-3 flex flex-col gap-3">
        <input type="hidden" name="sous_domaine" value={sousDomaine} />
        <fieldset className="flex flex-wrap gap-x-5 gap-y-2">
          <legend className={cn(classeLibelle, "mb-2")}>Modules ouverts à ce client</legend>
          {catalogue.map((m) => (
            <label key={m.code} className="flex min-h-11 items-center gap-2 text-sm text-kl-text">
              <input
                type="checkbox"
                name="modules"
                value={m.code}
                checked={choisis.includes(m.code)}
                onChange={(e) => setChoisis((l) => (e.target.checked ? [...l, m.code] : l.filter((x) => x !== m.code)))}
                className="size-4 accent-kl-accent"
              />
              {m.name}
            </label>
          ))}
        </fieldset>
        {choisis.includes("kollex") && !ouverts.includes("kollex") ? (
          kollexAuto ? (
            <CreationKollex sousDomaine={sousDomaine} emailInvite={emailInvite} />
          ) : (
            <p role="note" data-testid="rappel-kollex-modules" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-text-2">
              Kollex : l&apos;ouvrir ici ne crée pas le CSE dans Kollex. S&apos;il n&apos;y existe pas encore ({sousDomaine}.{MODULES_EXTERNES.kollex}), la tuile
              affichera « Ce CSE n&apos;existe pas ».
            </p>
          )
        ) : null}
        <button type="submit" disabled={enCours || inchange} className={cn(classePetitBouton, "w-fit")}>
          {enCours ? "Enregistrement…" : "Enregistrer les modules"}
        </button>
      </form>
      <p className="mt-2 text-xs text-kl-muted">
        Un module retiré disparaît aussitôt chez le client ; ses données sont gardées. L&apos;admin du client peut masquer un module ouvert, jamais en ouvrir un.
      </p>
      {resultat && !resultat.ok ? <p role="alert" className="mt-2 text-sm text-kl-danger">{resultat.erreur}</p> : null}
      {resultat?.ok && inchange ? <p role="status" className="mt-2 text-sm">{resultat.message}</p> : null}
    </details>
  );
}

/** Kollex ouvert à un client existant : son CSE est créé dans Kollex, avec un premier admin (décision du 22/12/2026). */
function CreationKollex({ sousDomaine, emailInvite }: { sousDomaine: string; emailInvite: string }) {
  const [creer, setCreer] = useState(true);
  const id = `email-kollex-${sousDomaine}`;
  return (
    <div data-testid="creation-kollex" className="flex flex-col gap-2 rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-text-2">
      <label className="flex min-h-11 items-center gap-2 text-kl-text">
        <input type="checkbox" name="creer_kollex" value="1" checked={creer} onChange={(e) => setCreer(e.target.checked)} className="size-4 shrink-0 accent-kl-accent" />
        <span className="min-w-0 break-words">Créer aussi son espace dans Kollex ({sousDomaine}.{MODULES_EXTERNES.kollex})</span>
      </label>
      {creer ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={id} className={classeLibelle}>Adresse e-mail de son admin dans Kollex</label>
          <input id={id} name="email_admin_kollex" type="email" required autoComplete="off" defaultValue={emailInvite} className={classeChamp} />
          <p className="text-xs text-kl-muted">En général, l&apos;admin du client. Si l&apos;espace existe déjà, ses données sont gardées et cette personne en devient admin.</p>
        </div>
      ) : (
        <p className="text-xs text-kl-muted">À décocher seulement si son espace Kollex existe déjà : sinon la tuile affichera « Ce CSE n&apos;existe pas ».</p>
      )}
    </div>
  );
}

/** Suppression : irréversible, confirmée en saisissant à nouveau l'adresse (sous-domaine) du client. */
function Supprimer({ client: c, action, enCours, erreur, kollexAuto }: { client: ClientAffiche; action: ActionSuppression; enCours: boolean; erreur: string | null; kollexAuto: boolean }) {
  const id = `confirmation-${c.sousDomaine}`;
  return (
    <details className="group border-t border-kl-line pt-4" open={erreur !== null || undefined}>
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
