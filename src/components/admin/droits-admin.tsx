"use client";

// Rubrique « Vos droits » (migration 34) : formulaire de l'admin (thème, question,
// réponse, PDF) et suppression avec confirmation.
import { startTransition, useActionState, useState, useTransition } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { enregistrerFiche, supprimerFiche, type ResultatFiche } from "@/app/admin/droits/actions";
import { classeBoutonDanger, classeFenetre, classeFond, classePetitBoutonDanger } from "@/components/admin/commun";
import { classeBouton, classeBoutonSecondaire, classeChamp, classeLibelle, classeSection } from "@/components/ecran-cse";
import { QUESTION_MAX, REPONSE_MAX, THEMES, type Theme } from "@/lib/droits-regles";
import { DOCUMENT_MAX_LIBELLE, DOCUMENT_MAX_OCTETS } from "@/lib/elections-regles";
import { cn } from "@/lib/utils";

const classeZone =
  "min-h-40 w-full min-w-0 resize-y rounded-kl-control border border-kl-line bg-kl-surface px-3 py-2.5 text-base leading-relaxed text-kl-text outline-none placeholder:text-kl-muted focus-visible:border-kl-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus";
const facultatif = <span className="font-normal text-kl-muted">(facultatif)</span>;

export type ValeursFiche = {
  id: string;
  theme: Theme;
  question: string;
  reponse: string;
  pdfUrl: string | null;
  aUnPdf: boolean;
};

export function FormulaireFiche({ valeurs }: { valeurs: ValeursFiche | null }) {
  const [resultat, action, enCours] = useActionState<ResultatFiche, FormData>(enregistrerFiche, null);
  const [erreurLocale, setErreurLocale] = useState<string | null>(null);

  function soumettre(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErreurLocale(null);
    const donnees = new FormData(e.currentTarget);
    const f = donnees.get("pdf");
    if (f instanceof File && f.size > 0) {
      if (f.type && f.type !== "application/pdf") return setErreurLocale("Le document doit être un fichier PDF.");
      if (f.size > DOCUMENT_MAX_OCTETS) return setErreurLocale(`Fichier trop lourd (${DOCUMENT_MAX_LIBELLE} au plus).`);
    } else {
      donnees.delete("pdf");
    }
    startTransition(() => action(donnees));
  }

  const erreur = erreurLocale ?? (resultat && !resultat.ok ? resultat.erreur : null);
  return (
    <form onSubmit={soumettre} className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="formulaire-fiche">
      {valeurs ? <input type="hidden" name="id" value={valeurs.id} /> : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="theme-fiche" className={classeLibelle}>Thème</label>
        <select id="theme-fiche" name="theme" required defaultValue={valeurs?.theme ?? "mutuelle"} className={classeChamp}>
          {Object.entries(THEMES).map(([code, libelle]) => (
            <option key={code} value={code}>{libelle}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="question-fiche" className={classeLibelle}>Question ou titre du document</label>
        <input
          id="question-fiche"
          name="question"
          required
          maxLength={QUESTION_MAX}
          defaultValue={valeurs?.question}
          placeholder="Ex. : Comment ajouter mon conjoint à la mutuelle ?"
          className={classeChamp}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="reponse-fiche" className={classeLibelle}>Réponse ou description {facultatif}</label>
        <textarea
          id="reponse-fiche"
          name="reponse"
          rows={7}
          maxLength={REPONSE_MAX}
          defaultValue={valeurs?.reponse}
          placeholder="Une réponse claire, avec les démarches et les contacts utiles. Les salariés peuvent chercher dans ce texte."
          className={classeZone}
        />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className={cn(classeLibelle, "mb-1.5")}>Document PDF {facultatif}</legend>
        {valeurs?.pdfUrl ? (
          <a href={valeurs.pdfUrl} target="_blank" rel="noopener noreferrer" className="self-start text-sm font-medium text-kl-text underline underline-offset-4">
            Voir le document actuel
          </a>
        ) : null}
        <input id="pdf-fiche" name="pdf" type="file" accept="application/pdf" className="max-w-full text-sm" aria-describedby="aide-pdf-fiche" aria-label="Document PDF" />
        <p id="aide-pdf-fiche" className="text-xs text-kl-muted">
          Accord d&apos;entreprise, notice de la mutuelle… Fichier PDF, {DOCUMENT_MAX_LIBELLE} au plus. Il faut au moins la réponse ou le document.
        </p>
        {valeurs?.aUnPdf ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="retirer_pdf" />
            Retirer le document
          </label>
        ) : null}
      </fieldset>
      {erreur ? (
        <p role="alert" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-danger">{erreur}</p>
      ) : resultat?.ok ? (
        <p role="status" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm" data-testid="fiche-resultat">
          Fiche enregistrée.
        </p>
      ) : null}
      <button type="submit" disabled={enCours} className={cn(classeBouton, "sm:w-auto sm:self-start sm:px-8")}>
        {enCours ? "Enregistrement…" : valeurs ? "Enregistrer les modifications" : "Publier la fiche"}
      </button>
    </form>
  );
}

export function SuppressionFiche({ id, question }: { id: string; question: string }) {
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  function confirmer() {
    setErreur(null);
    demarrer(async () => {
      const r = await supprimerFiche(id);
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
      <AlertDialog.Trigger className={cn(classePetitBoutonDanger, "self-start")}>Supprimer la fiche</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={classeFond} />
        <AlertDialog.Popup className={classeFenetre}>
          <AlertDialog.Title className={classeSection}>{`Supprimer « ${question} » ?`}</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-muted-foreground">
            La fiche et son document sont supprimés. Les salariés ne la verront plus. Cette action est définitive.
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
