"use client";

// Invitations (T5c, T5d) : créer (code individuel ou collectif), copier le lien,
// suivre les utilisations, ouvrir l'affiche, révoquer (avec confirmation).
// Repris de Kollex (components/admin/invitation-manager.tsx), adapté au HUB.
import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { creerInvitation, revoquerInvitation, type ResultatCreation } from "@/app/admin/invitations/actions";
import { Lien, classeBoutonDanger, classeFenetre, classeFond, classePetitBouton, classePetitBoutonDanger } from "@/components/admin/commun";
import { classeBouton, classeBoutonSecondaire, classeChamp, classeSection } from "@/components/ecran-cse";
import {
  AVERTISSEMENT_COLLECTIF,
  PLACES_MAX,
  PLACES_MIN_COLLECTIF,
  PLACES_PAR_DEFAUT,
  compteurUtilisations,
  type StatutInvitation,
  type TypeInvitation,
} from "@/lib/invitations";

export type LigneInvitation = {
  id: string;
  type: TypeInvitation;
  /** Invitation du premier admin, créée par le serveur (T6b). */
  admin: boolean;
  email: string | null;
  /** Code en clair si l'invitation est active ; sinon « DEMB-… ». */
  code: string;
  statut: StatutInvitation;
  utiliseePar: string | null;
  creePar: string;
  creeLe: string;
  expireLe: string;
  /** Lien à transmettre (invitation active seulement). */
  lien: string | null;
  places: number;
  utilisations: number;
  /** Code collectif : membres qui l'ont utilisé. */
  membres: { nom: string; le: string }[];
};

const LIBELLE_STATUT: Record<StatutInvitation, string> = {
  active: "Active",
  utilisee: "Utilisée",
  complet: "Complet",
  expiree: "Expirée",
  revoquee: "Révoquée",
};

// Pastilles d'état (StatusChip de Kollex) : le libellé porte l'information ; la couleur ne
// s'ajoute que si elle dit quelque chose (active = accent, révoquée = erreur).
const TON_STATUT: Record<StatutInvitation, string> = {
  active: "bg-kl-accent text-kl-on-accent",
  utilisee: "bg-kl-surface-2 text-kl-text-2",
  complet: "bg-kl-surface-2 text-kl-text",
  expiree: "bg-kl-surface-2 text-kl-muted",
  revoquee: "border border-kl-danger text-kl-danger",
};

const LIBELLE_TYPE: Record<TypeInvitation, string> = {
  nominative: "Nominative",
  code: "Code",
  collectif: "Code collectif",
};

function Creation({ bornes }: { bornes: { min: string; defaut: string; max: string } }) {
  const [resultat, action, enCours] = useActionState<ResultatCreation, FormData>(creerInvitation, null);
  const [genre, setGenre] = useState<"individuel" | "collectif">("individuel");
  const collectif = genre === "collectif";
  return (
    <section className="flex flex-col gap-3 rounded-kl-panel bg-kl-surface p-4 sm:p-5">
      <h2 className={classeSection}>Nouvelle invitation</h2>
      <form action={action} className="flex flex-col gap-3">
        <fieldset className="flex flex-col gap-2 text-sm">
          <legend className="mb-1">Type</legend>
          <label className="flex items-center gap-2">
            <input type="radio" name="genre" value="individuel" checked={!collectif} onChange={() => setGenre("individuel")} />
            Code individuel
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="genre" value="collectif" checked={collectif} onChange={() => setGenre("collectif")} />
            Code collectif (affichage)
          </label>
        </fieldset>
        {collectif ? (
          <>
            <p className="rounded-kl-control border-l-4 border-kl-accent bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-text" data-testid="avertissement-collectif">
              {AVERTISSEMENT_COLLECTIF}
            </p>
            <label className="flex flex-col gap-1 text-sm">
              <span>Nombre maximal d&apos;utilisations</span>
              <input
                name="places"
                type="number"
                required
                min={PLACES_MIN_COLLECTIF}
                max={PLACES_MAX}
                step={1}
                defaultValue={PLACES_PAR_DEFAUT}
                className={classeChamp}
              />
            </label>
          </>
        ) : (
          <label className="flex flex-col gap-1 text-sm">
            <span>Adresse e-mail (facultatif)</span>
            <input name="email" type="email" autoComplete="off" placeholder="prenom.nom@exemple.fr" className={classeChamp} />
            <span className="text-[13px] text-kl-muted">
              Avec une adresse : invitation réservée à cette personne. Sans adresse : un code que vous transmettez vous-même.
            </span>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm">
          <span>Expire le</span>
          <input name="expiration" type="date" required min={bornes.min} max={bornes.max} defaultValue={bornes.defaut} className={classeChamp} />
          <span className="text-[13px] text-kl-muted">
            {collectif ? "Obligatoire" : "30 jours par défaut"}, 90 jours au plus (jusqu&apos;à 23 h 59, heure de Paris).
          </span>
        </label>
        <button type="submit" disabled={enCours} className={classeBouton}>
          {collectif ? "Créer le code collectif" : "Créer l'invitation"}
        </button>
      </form>
      {resultat?.ok === false ? (
        <p role="alert" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-danger">{resultat.erreur}</p>
      ) : null}
      {resultat?.ok ? (
        <div role="status" className="flex flex-col gap-2 rounded-kl-control bg-kl-surface-2 p-3 text-sm" data-testid="invitation-creee">
          {resultat.type === "nominative" ? (
            <p>
              Invitation créée pour <strong>{resultat.email}</strong>. Un e-mail de connexion (lien et code, valables 15 minutes) lui est
              envoyé. Passé ce délai, ou sans e-mail reçu, envoyez-lui le lien de connexion de votre CSE : elle y saisit son adresse et rejoint
              le CSE.
            </p>
          ) : (
            <>
              <p>
                {resultat.type === "collectif" ? `Code collectif créé (${resultat.places} utilisations).` : "Invitation créée."} Code :{" "}
                <strong className="font-mono tracking-wider" data-testid="code-cree">{resultat.code}</strong>
              </p>
              <p>Transmettez ce lien à la personne :</p>
            </>
          )}
          {resultat.lien ? <Lien lien={resultat.lien} /> : null}
          {resultat.type === "collectif" ? (
            <Link href={`/admin/invitations/${resultat.id}/affiche`} className={classePetitBouton}>
              Ouvrir l&apos;affiche à imprimer
            </Link>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function Revocation({ ligne }: { ligne: LigneInvitation }) {
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const cible = ligne.type === "nominative" ? `pour ${ligne.email}` : ligne.code;
  function confirmer() {
    setErreur(null);
    demarrer(async () => {
      const r = await revoquerInvitation(ligne.id);
      if (r.ok) setOuvert(false);
      else setErreur(r.erreur);
    });
  }
  return (
    <AlertDialog.Root open={ouvert} onOpenChange={(o) => { setOuvert(o); setErreur(null); }}>
      <AlertDialog.Trigger className={classePetitBoutonDanger}>Révoquer</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={classeFond} />
        <AlertDialog.Popup className={classeFenetre}>
          <AlertDialog.Title className={classeSection}>Révoquer l&apos;invitation {cible} ?</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-muted-foreground">
            Le lien ne permettra plus de rejoindre le CSE{ligne.type === "collectif" ? " (pensez à retirer l'affiche)" : ""}. Cette action est
            définitive.
          </AlertDialog.Description>
          {erreur ? <p role="alert" className="text-sm text-kl-danger">{erreur}</p> : null}
          <div className="flex gap-3">
            <AlertDialog.Close className={classeBoutonSecondaire}>Annuler</AlertDialog.Close>
            <button type="button" onClick={confirmer} disabled={enCours} className={classeBoutonDanger}>
              Confirmer la révocation
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

function Liste({ lignes }: { lignes: LigneInvitation[] }) {
  if (lignes.length === 0) return <p className="text-sm text-muted-foreground">Aucune invitation pour l&apos;instant.</p>;
  return (
    <ul className="flex flex-col divide-y divide-kl-line rounded-kl-panel bg-kl-surface" data-testid="invitations">
      {lignes.map((l) => (
        <li key={l.id} className="flex flex-col gap-2 p-4" data-testid="invitation" data-statut={l.statut} data-type={l.type}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center rounded-kl-pill px-2.5 py-1 text-[13px] leading-none font-semibold ${TON_STATUT[l.statut]}`} data-testid="statut">
              {l.statut === "utilisee" && l.utiliseePar ? `Utilisée par ${l.utiliseePar}` : LIBELLE_STATUT[l.statut]}
            </span>
            <span className="text-[13px] text-kl-muted">{LIBELLE_TYPE[l.type]}{l.admin ? " · admin" : ""}</span>
            {l.type === "nominative" ? <span className="text-sm font-medium">{l.email}</span> : null}
            <span className="font-mono text-sm tracking-wider" data-testid="code">{l.type === "nominative" ? "" : l.code}</span>
          </div>
          {l.type === "collectif" ? (
            <p className="text-sm font-medium" data-testid="compteur">{compteurUtilisations(l.utilisations, l.places)}</p>
          ) : null}
          <p className="text-[13px] text-kl-muted">
            Créée par {l.creePar} le {l.creeLe} · expire le {l.expireLe}
          </p>
          {l.membres.length > 0 ? (
            <details className="text-sm" data-testid="membres-code">
              <summary className="cursor-pointer text-muted-foreground">Membres qui l&apos;ont utilisé ({l.membres.length})</summary>
              <ul className="mt-2 flex flex-col gap-1">
                {l.membres.map((m, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span>{m.nom}</span>
                    <span className="text-muted-foreground">{m.le}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {l.statut === "active" ? (
            <div className="flex flex-col gap-2">
              {l.lien ? (
                <>
                  {l.type === "nominative" ? (
                    <p className="text-[13px] text-kl-muted">Lien de connexion du CSE à envoyer à cette personne :</p>
                  ) : null}
                  <Lien lien={l.lien} />
                </>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {l.type === "collectif" ? (
                  <Link href={`/admin/invitations/${l.id}/affiche`} className={classePetitBouton}>Affiche</Link>
                ) : null}
                <Revocation ligne={l} />
              </div>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function InvitationsAdmin({ lignes, bornes }: { lignes: LigneInvitation[]; bornes: { min: string; defaut: string; max: string } }) {
  return (
    <div className="flex flex-col gap-6">
      <Creation bornes={bornes} />
      <section className="flex flex-col gap-3">
        <h2 className={classeSection}>Invitations du CSE</h2>
        <Liste lignes={lignes} />
      </section>
    </div>
  );
}
