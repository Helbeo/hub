"use client";

// Rubrique « Comptes rendus » (migration 33) : formulaire de l'admin (titre, date, type,
// résumé, PDF) et suppression avec confirmation.
import { startTransition, useActionState, useState, useTransition } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { enregistrerCompteRendu, supprimerCompteRendu, type ResultatCompteRendu } from "@/app/admin/reunions/actions";
import { classeBoutonDanger, classeFenetre, classeFond, classePetitBoutonDanger } from "@/components/admin/commun";
import { classeBouton, classeBoutonSecondaire, classeChamp, classeLibelle, classeSection } from "@/components/ecran-cse";
import { DOCUMENT_MAX_LIBELLE, DOCUMENT_MAX_OCTETS } from "@/lib/elections-regles";
import { RESUME_MAX, TITRE_MAX, TYPES_REUNION, type TypeReunion } from "@/lib/reunions-regles";
import { cn } from "@/lib/utils";

const classeZone =
  "min-h-32 w-full min-w-0 resize-y rounded-kl-control border border-kl-line bg-kl-surface px-3 py-2.5 text-base leading-relaxed text-kl-text outline-none placeholder:text-kl-muted focus-visible:border-kl-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus";
const facultatif = <span className="font-normal text-kl-muted">(facultatif)</span>;

export type ValeursCompteRendu = {
  id: string;
  titre: string;
  date: string;
  type: TypeReunion;
  resume: string;
  pdfUrl: string | null;
  aUnPdf: boolean;
};

export function FormulaireCompteRendu({ valeurs }: { valeurs: ValeursCompteRendu | null }) {
  const [resultat, action, enCours] = useActionState<ResultatCompteRendu, FormData>(enregistrerCompteRendu, null);
  const [erreurLocale, setErreurLocale] = useState<string | null>(null);

  function soumettre(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErreurLocale(null);
    const donnees = new FormData(e.currentTarget);
    const f = donnees.get("pdf");
    if (f instanceof File && f.size > 0) {
      if (f.type && f.type !== "application/pdf") return setErreurLocale("Le compte rendu doit être un fichier PDF.");
      if (f.size > DOCUMENT_MAX_OCTETS) return setErreurLocale(`Fichier trop lourd (${DOCUMENT_MAX_LIBELLE} au plus).`);
    } else {
      donnees.delete("pdf");
    }
    startTransition(() => action(donnees));
  }

  const erreur = erreurLocale ?? (resultat && !resultat.ok ? resultat.erreur : null);
  return (
    <form onSubmit={soumettre} className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="formulaire-compte-rendu">
      {valeurs ? <input type="hidden" name="id" value={valeurs.id} /> : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="titre-cr" className={classeLibelle}>Titre</label>
        <input id="titre-cr" name="titre" required maxLength={TITRE_MAX} defaultValue={valeurs?.titre} placeholder="Ex. : Réunion du CSE de janvier" className={classeChamp} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="date-cr" className={classeLibelle}>Date de la réunion</label>
          <input id="date-cr" name="date" type="date" required defaultValue={valeurs?.date} className={classeChamp} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="type-cr" className={classeLibelle}>Type de réunion</label>
          <select id="type-cr" name="type" required defaultValue={valeurs?.type ?? "ordinaire"} className={classeChamp}>
            {Object.entries(TYPES_REUNION).map(([code, libelle]) => (
              <option key={code} value={code}>{libelle}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="resume-cr" className={classeLibelle}>Résumé ou ordre du jour {facultatif}</label>
        <textarea
          id="resume-cr"
          name="resume"
          rows={5}
          maxLength={RESUME_MAX}
          defaultValue={valeurs?.resume}
          placeholder="Points abordés, décisions, votes… Les salariés peuvent chercher dans ce texte."
          className={classeZone}
        />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className={cn(classeLibelle, "mb-1.5")}>PDF du compte rendu {facultatif}</legend>
        {valeurs?.pdfUrl ? (
          <a href={valeurs.pdfUrl} target="_blank" rel="noopener noreferrer" className="self-start text-sm font-medium text-kl-text underline underline-offset-4">
            Voir le PDF actuel
          </a>
        ) : null}
        <input id="pdf-cr" name="pdf" type="file" accept="application/pdf" className="max-w-full text-sm" aria-describedby="aide-pdf-cr" aria-label="PDF du compte rendu" />
        <p id="aide-pdf-cr" className="text-xs text-kl-muted">
          Fichier PDF, {DOCUMENT_MAX_LIBELLE} au plus. Il faut au moins le PDF ou un résumé.
        </p>
        {valeurs?.aUnPdf ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="retirer_pdf" />
            Retirer le PDF
          </label>
        ) : null}
      </fieldset>
      {erreur ? (
        <p role="alert" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-danger">{erreur}</p>
      ) : resultat?.ok ? (
        <p role="status" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm" data-testid="compte-rendu-resultat">
          Compte rendu enregistré.
        </p>
      ) : null}
      <button type="submit" disabled={enCours} className={cn(classeBouton, "sm:w-auto sm:self-start sm:px-8")}>
        {enCours ? "Enregistrement…" : valeurs ? "Enregistrer les modifications" : "Publier le compte rendu"}
      </button>
    </form>
  );
}

export function SuppressionCompteRendu({ id, titre }: { id: string; titre: string }) {
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  function confirmer() {
    setErreur(null);
    demarrer(async () => {
      const r = await supprimerCompteRendu(id);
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
      <AlertDialog.Trigger className={cn(classePetitBoutonDanger, "self-start")}>Supprimer le compte rendu</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={classeFond} />
        <AlertDialog.Popup className={classeFenetre}>
          <AlertDialog.Title className={classeSection}>{`Supprimer « ${titre} » ?`}</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-muted-foreground">
            Le compte rendu et son PDF sont supprimés. Les salariés ne le verront plus. Cette action est définitive.
          </AlertDialog.Description>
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
