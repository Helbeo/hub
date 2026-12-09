"use client";

// Élections et candidats (migration 30) : formulaires de l'admin (élection ; liste de
// candidats avec sa profession de foi en PDF) et suppressions avec confirmation.
import { startTransition, useActionState, useState, useTransition } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import {
  enregistrerElection,
  enregistrerListe,
  supprimerElection,
  supprimerListe,
  type ResultatElection,
} from "@/app/admin/elus/elections/actions";
import { classeBoutonDanger, classeFenetre, classeFond, classePetitBoutonDanger } from "@/components/admin/commun";
import { classeBouton, classeBoutonSecondaire, classeChamp, classeLibelle, classeSection } from "@/components/ecran-cse";
import { COLLEGE_MAX, DOCUMENT_MAX_LIBELLE, DOCUMENT_MAX_OCTETS, LIEN_MAX, LISTE_NOM_MAX, MODALITES_MAX, TITRE_MAX } from "@/lib/elections-regles";
import { cn } from "@/lib/utils";

const classeZone =
  "min-h-24 w-full min-w-0 resize-y rounded-kl-control border border-kl-line bg-kl-surface px-3 py-2.5 text-base leading-relaxed text-kl-text outline-none placeholder:text-kl-muted focus-visible:border-kl-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus";
const facultatif = <span className="font-normal text-kl-muted">(facultatif)</span>;

function Message({ resultat, erreurLocale, ok, testid }: { resultat: ResultatElection; erreurLocale?: string | null; ok: string; testid: string }) {
  const erreur = erreurLocale ?? (resultat && !resultat.ok ? resultat.erreur : null);
  if (erreur) return <p role="alert" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-danger">{erreur}</p>;
  if (resultat?.ok) {
    return (
      <p role="status" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm" data-testid={testid}>
        {ok}
      </p>
    );
  }
  return null;
}

export type ValeursElection = { id: string; titre: string; premierTour: string; secondTour: string; modalites: string; lien: string };

export function FormulaireElection({ valeurs }: { valeurs: ValeursElection | null }) {
  const [resultat, action, enCours] = useActionState<ResultatElection, FormData>(enregistrerElection, null);
  return (
    <form action={action} className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="formulaire-election">
      {valeurs ? <input type="hidden" name="id" value={valeurs.id} /> : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="titre-election" className={classeLibelle}>Titre</label>
        <input id="titre-election" name="titre" required maxLength={TITRE_MAX} defaultValue={valeurs?.titre} placeholder="Ex. : Élections du CSE 2027" className={classeChamp} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="premier-tour" className={classeLibelle}>Premier tour</label>
          <input id="premier-tour" name="premier_tour" type="date" required defaultValue={valeurs?.premierTour} className={classeChamp} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="second-tour" className={classeLibelle}>Second tour {facultatif}</label>
          <input id="second-tour" name="second_tour" type="date" defaultValue={valeurs?.secondTour} className={classeChamp} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="modalites-election" className={classeLibelle}>Modalités {facultatif}</label>
        <textarea
          id="modalites-election"
          name="modalites"
          rows={3}
          maxLength={MODALITES_MAX}
          defaultValue={valeurs?.modalites}
          placeholder="Vote électronique ou à l'urne, horaires, bureaux de vote…"
          className={classeZone}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="lien-election" className={classeLibelle}>Lien d&apos;information ou de vote {facultatif}</label>
        <input id="lien-election" name="lien" type="url" inputMode="url" maxLength={LIEN_MAX} defaultValue={valeurs?.lien} placeholder="https://…" pattern="https://.+" title="Adresse complète commençant par https://" className={classeChamp} />
      </div>
      <Message resultat={resultat} ok="Élection enregistrée." testid="election-resultat" />
      <button type="submit" disabled={enCours} className={cn(classeBouton, "sm:w-auto sm:self-start sm:px-8")}>
        {enCours ? "Enregistrement…" : valeurs ? "Enregistrer les modifications" : "Créer l'élection"}
      </button>
    </form>
  );
}

export type ValeursListe = {
  id: string;
  nom: string;
  college: string;
  titulaires: string;
  suppleants: string;
  professionDeFoiUrl: string | null;
  aUneProfessionDeFoi: boolean;
};

export function FormulaireListe({ electionId, valeurs }: { electionId: string; valeurs: ValeursListe | null }) {
  const [resultat, action, enCours] = useActionState<ResultatElection, FormData>(enregistrerListe, null);
  const [erreurLocale, setErreurLocale] = useState<string | null>(null);

  function soumettre(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErreurLocale(null);
    const donnees = new FormData(e.currentTarget);
    const f = donnees.get("profession_de_foi");
    if (f instanceof File && f.size > 0) {
      if (f.type && f.type !== "application/pdf") return setErreurLocale("La profession de foi doit être un fichier PDF.");
      if (f.size > DOCUMENT_MAX_OCTETS) return setErreurLocale(`Fichier trop lourd (${DOCUMENT_MAX_LIBELLE} au plus).`);
    } else {
      donnees.delete("profession_de_foi");
    }
    startTransition(() => action(donnees));
  }

  const aideCandidats = "Un candidat par ligne, dans l'ordre de la liste. Vous pouvez ajouter le poste après une virgule.";
  return (
    <form onSubmit={soumettre} className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="formulaire-liste">
      <input type="hidden" name="election_id" value={electionId} />
      {valeurs ? <input type="hidden" name="id" value={valeurs.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="nom-liste" className={classeLibelle}>Nom de la liste</label>
          <input id="nom-liste" name="nom" required maxLength={LISTE_NOM_MAX} defaultValue={valeurs?.nom} placeholder="Ex. : Liste unie, CFDT…" className={classeChamp} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="college-liste" className={classeLibelle}>Collège {facultatif}</label>
          <input id="college-liste" name="college" maxLength={COLLEGE_MAX} defaultValue={valeurs?.college} placeholder="Ex. : Cadres" className={classeChamp} />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="titulaires-liste" className={classeLibelle}>Candidats titulaires</label>
          <textarea id="titulaires-liste" name="titulaires" rows={5} defaultValue={valeurs?.titulaires} placeholder={"Chloé Durand, Logistique\nMarc Petit"} aria-describedby="aide-candidats" className={classeZone} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="suppleants-liste" className={classeLibelle}>Candidats suppléants</label>
          <textarea id="suppleants-liste" name="suppleants" rows={5} defaultValue={valeurs?.suppleants} aria-describedby="aide-candidats" className={classeZone} />
        </div>
      </div>
      <p id="aide-candidats" className="-mt-2 text-xs text-kl-muted">{aideCandidats}</p>
      <fieldset className="flex flex-col gap-2">
        <legend className={cn(classeLibelle, "mb-1.5")}>Profession de foi {facultatif}</legend>
        {valeurs?.professionDeFoiUrl ? (
          <a href={valeurs.professionDeFoiUrl} target="_blank" rel="noopener noreferrer" className="self-start text-sm font-medium text-kl-text underline underline-offset-4">
            Voir la profession de foi actuelle
          </a>
        ) : null}
        <input id="profession-de-foi" name="profession_de_foi" type="file" accept="application/pdf" className="max-w-full text-sm" aria-describedby="aide-pdf" aria-label="Profession de foi (PDF)" />
        <p id="aide-pdf" className="text-xs text-kl-muted">Fichier PDF, {DOCUMENT_MAX_LIBELLE} au plus. Les salariés l&apos;ouvrent depuis « Vos élus ».</p>
        {valeurs?.aUneProfessionDeFoi ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="retirer_profession_de_foi" />
            Retirer la profession de foi
          </label>
        ) : null}
      </fieldset>
      <Message resultat={resultat} erreurLocale={erreurLocale} ok="Liste enregistrée." testid="liste-resultat" />
      <button type="submit" disabled={enCours} className={cn(classeBouton, "sm:w-auto sm:self-start sm:px-8")}>
        {enCours ? "Enregistrement…" : valeurs ? "Enregistrer les modifications" : "Ajouter la liste"}
      </button>
    </form>
  );
}

function Suppression({ bouton, titre, texte, supprimer }: { bouton: string; titre: string; texte: string; supprimer: () => Promise<{ ok: false; erreur: string } | undefined> }) {
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  function confirmer() {
    setErreur(null);
    demarrer(async () => {
      const r = await supprimer();
      if (r && !r.ok) setErreur(r.erreur);
    });
  }
  return (
    <AlertDialog.Root
      open={ouvert}
      onOpenChange={(o) => {
        setOuvert(o);
        setErreur(null);
      }}
    >
      <AlertDialog.Trigger className={cn(classePetitBoutonDanger, "self-start")}>{bouton}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={classeFond} />
        <AlertDialog.Popup className={classeFenetre}>
          <AlertDialog.Title className={classeSection}>{titre}</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-muted-foreground">{texte}</AlertDialog.Description>
          {erreur ? <p role="alert" className="text-sm text-kl-danger">{erreur}</p> : null}
          <div className="flex gap-3">
            <AlertDialog.Close className={classeBoutonSecondaire}>Annuler</AlertDialog.Close>
            <button type="button" onClick={confirmer} disabled={enCours} className={classeBoutonDanger}>
              Supprimer
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

export function SuppressionElection({ id, titre }: { id: string; titre: string }) {
  return (
    <Suppression
      bouton="Supprimer l'élection"
      titre={`Supprimer « ${titre} » ?`}
      texte="L'élection, ses listes, ses candidats et les professions de foi sont supprimés. Cette action est définitive."
      supprimer={() => supprimerElection(id)}
    />
  );
}

export function SuppressionListe({ id, nom }: { id: string; nom: string }) {
  return (
    <Suppression
      bouton="Supprimer la liste"
      titre={`Supprimer « ${nom} » ?`}
      texte="La liste, ses candidats et sa profession de foi sont supprimés. Cette action est définitive."
      supprimer={() => supprimerListe(id)}
    />
  );
}
