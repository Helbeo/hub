"use client";

// Membres (T5d) : liste et « Retirer du CSE » avec confirmation. Si la personne a
// rejoint par un code collectif encore actif, la fenêtre propose de le révoquer aussi
// (le blocage du retour est lié au compte : la révocation est la vraie parade).
import { useState, useTransition } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { retirerMembre } from "@/app/admin/membres/actions";
import { classeBoutonDanger, classeFenetre, classeFond, classePetitBouton } from "@/components/admin/commun";
import { classeBoutonSecondaire } from "@/components/ecran-cse";

export type LigneMembre = {
  userId: string;
  nom: string;
  role: string;
  arrivee: string;
  /** Code utilisé pour rejoindre (affiché selon son statut), ou null. */
  code: string | null;
  retirable: boolean;
  codeCollectifActif: { id: string; code: string } | null;
};

function Retrait({ ligne }: { ligne: LigneMembre }) {
  const [ouvert, setOuvert] = useState(false);
  const [revoquer, setRevoquer] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  function confirmer() {
    setErreur(null);
    demarrer(async () => {
      const r = await retirerMembre(ligne.userId, revoquer && ligne.codeCollectifActif ? ligne.codeCollectifActif.id : null);
      if (r.ok) setOuvert(false);
      else setErreur(r.erreur);
    });
  }
  return (
    <AlertDialog.Root
      open={ouvert}
      onOpenChange={(o) => {
        setOuvert(o);
        setErreur(null);
        setRevoquer(false);
      }}
    >
      <AlertDialog.Trigger className={`${classePetitBouton} text-destructive`}>Retirer du CSE</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={classeFond} />
        <AlertDialog.Popup className={classeFenetre}>
          <AlertDialog.Title className="text-lg font-semibold">Retirer {ligne.nom} du CSE ?</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-muted-foreground">
            Son compte est conservé mais ne fait plus partie du CSE. Il ne pourra revenir que par une nouvelle invitation nominative à son
            adresse.
          </AlertDialog.Description>
          {ligne.codeCollectifActif ? (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={revoquer} onChange={(e) => setRevoquer(e.target.checked)} className="mt-1" />
              <span>
                Révoquer aussi le code {ligne.codeCollectifActif.code.slice(0, 4)}-… (il faudra réimprimer l&apos;affiche)
              </span>
            </label>
          ) : null}
          {erreur ? <p role="alert" className="text-sm text-destructive">{erreur}</p> : null}
          <div className="flex gap-3">
            <AlertDialog.Close className={classeBoutonSecondaire}>Annuler</AlertDialog.Close>
            <button type="button" onClick={confirmer} disabled={enCours} className={classeBoutonDanger}>
              Retirer
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

export function MembresAdmin({ lignes }: { lignes: LigneMembre[] }) {
  return (
    <ul className="flex flex-col divide-y divide-border rounded-xl border border-border" data-testid="membres">
      {lignes.map((l) => (
        <li key={l.userId} className="flex flex-wrap items-center justify-between gap-3 p-4" data-testid="membre">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="font-medium">{l.nom}</span>
            <span className="text-xs text-muted-foreground">
              {l.role} · depuis le {l.arrivee}
              {l.code ? ` · code ${l.code}` : ""}
            </span>
          </div>
          {l.retirable ? <Retrait ligne={l} /> : null}
        </li>
      ))}
    </ul>
  );
}
