"use client";

// Brique « Mes avantages » (migration 26) : formulaire de l'admin (publier, modifier) et
// suppression avec confirmation.
import { useActionState, useState, useTransition } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { enregistrerAvantage, supprimerAvantage, type ResultatAvantage } from "@/app/admin/avantages/actions";
import { classeBoutonDanger, classeFenetre, classeFond, classePetitBoutonDanger } from "@/components/admin/commun";
import { classeBouton, classeBoutonSecondaire, classeChamp, classeLibelle, classeSection } from "@/components/ecran-cse";
import { CATEGORIES, CODE_MAX, DESCRIPTION_MAX, LIEN_MAX, TITRE_MAX } from "@/lib/avantages-regles";
import { cn } from "@/lib/utils";

export type ValeursAvantage = {
  id: string;
  titre: string;
  categorie: string;
  description: string;
  code: string;
  lien: string;
  fin: string;
};

const classeZone =
  "min-h-28 w-full min-w-0 resize-y rounded-kl-control border border-kl-line bg-kl-surface px-3 py-2.5 text-base leading-relaxed text-kl-text outline-none placeholder:text-kl-muted focus-visible:border-kl-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus";

const facultatif = <span className="font-normal text-kl-muted">(facultatif)</span>;

export function FormulaireAvantage({ valeurs, minDate }: { valeurs: ValeursAvantage | null; minDate: string }) {
  const [resultat, action, enCours] = useActionState<ResultatAvantage, FormData>(enregistrerAvantage, null);
  const erreur = resultat && !resultat.ok ? resultat.erreur : null;

  return (
    <form action={action} className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="formulaire-avantage">
      {valeurs ? <input type="hidden" name="id" value={valeurs.id} /> : null}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="titre-avantage" className={classeLibelle}>Titre</label>
        <input id="titre-avantage" name="titre" required maxLength={TITRE_MAX} defaultValue={valeurs?.titre} placeholder="Ex. : -20 % sur les abonnements de la salle de sport" className={classeChamp} />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className={cn(classeLibelle, "mb-1.5")}>Catégorie</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CATEGORIES.map((c, i) => (
            <label key={c.code} className="flex items-center gap-2 rounded-kl-control border border-kl-line p-3 text-sm has-checked:border-kl-focus">
              <input type="radio" name="categorie" value={c.code} required defaultChecked={valeurs ? valeurs.categorie === c.code : i === 0} />
              {c.singulier}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="description-avantage" className={classeLibelle}>Description {facultatif}</label>
        <textarea id="description-avantage" name="description" rows={4} maxLength={DESCRIPTION_MAX} defaultValue={valeurs?.description} placeholder="Conditions, comment en profiter, où s'adresser…" className={classeZone} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="code-avantage" className={classeLibelle}>Code promo {facultatif}</label>
          <input id="code-avantage" name="code" maxLength={CODE_MAX} defaultValue={valeurs?.code} placeholder="Ex. : CSE2027" autoComplete="off" className={classeChamp} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="fin-avantage" className={classeLibelle}>Valable jusqu&apos;au {facultatif}</label>
          <input id="fin-avantage" name="fin" type="date" min={valeurs ? undefined : minDate} defaultValue={valeurs?.fin} className={classeChamp} />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="lien-avantage" className={classeLibelle}>Lien vers l&apos;offre {facultatif}</label>
        <input id="lien-avantage" name="lien" type="url" inputMode="url" maxLength={LIEN_MAX} defaultValue={valeurs?.lien} placeholder="https://…" pattern="https://.+" title="Adresse complète commençant par https://" className={classeChamp} />
      </div>

      {erreur ? <p role="alert" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-danger">{erreur}</p> : null}
      {resultat?.ok ? (
        <p role="status" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm" data-testid="avantage-resultat">
          Avantage enregistré.
        </p>
      ) : null}

      <button type="submit" disabled={enCours} className={cn(classeBouton, "sm:w-auto sm:self-start sm:px-8")}>
        {enCours ? "Enregistrement…" : valeurs ? "Enregistrer les modifications" : "Publier l'avantage"}
      </button>
    </form>
  );
}

export function SuppressionAvantage({ id, titre }: { id: string; titre: string }) {
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  function confirmer() {
    setErreur(null);
    demarrer(async () => {
      const r = await supprimerAvantage(id);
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
      <AlertDialog.Trigger className={cn(classePetitBoutonDanger, "self-start")}>Supprimer l&apos;avantage</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={classeFond} />
        <AlertDialog.Popup className={classeFenetre}>
          <AlertDialog.Title className={classeSection}>Supprimer « {titre} » ?</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-muted-foreground">
            L&apos;avantage disparaît de « Mes avantages ». Cette action est définitive.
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
