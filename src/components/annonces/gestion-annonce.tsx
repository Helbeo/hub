"use client";

// Gestion d'une annonce (migration 29) : son auteur change l'état (réservée, vendue, de
// nouveau disponible) et la supprime ; un admin du CSE peut la retirer (modération).
// Suppression toujours confirmée. La base revérifie tout (set_status, delete_listing).
import { useState, useTransition } from "react";
import Link from "next/link";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Pencil } from "lucide-react";
import { changerEtat, supprimerAnnonce } from "@/app/(modules)/annonces/actions";
import { classeBoutonDanger, classeFenetre, classeFond, classePetitBouton, classePetitBoutonDanger } from "@/components/admin/commun";
import { classeBoutonSecondaire, classeSection } from "@/components/ecran-cse";
import type { Etat } from "@/lib/annonces-regles";
import { cn } from "@/lib/utils";

const BOUTONS: Record<Etat, { etat: Etat; libelle: string }[]> = {
  disponible: [
    { etat: "reserve", libelle: "Marquer réservée" },
    { etat: "vendu", libelle: "Marquer vendue" },
  ],
  reserve: [
    { etat: "vendu", libelle: "Marquer vendue" },
    { etat: "disponible", libelle: "Remettre disponible" },
  ],
  vendu: [{ etat: "disponible", libelle: "Remettre en vente" }],
};

export function GestionAnnonce({ id, titre, etat, mienne }: { id: string; titre: string; etat: Etat; mienne: boolean }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function changer(nouvel: Etat) {
    setErreur(null);
    demarrer(async () => {
      const r = await changerEtat(id, nouvel);
      if (!r.ok) setErreur(r.erreur);
    });
  }

  return (
    <div className="flex flex-col gap-3" data-testid="gestion-annonce">
      {mienne ? (
        <div className="flex flex-wrap gap-2">
          <Link href={`/annonces/${id}/modifier`} className={classePetitBouton}>
            <Pencil aria-hidden className="size-4" />
            Modifier
          </Link>
          {BOUTONS[etat].map((b) => (
            <button key={b.etat} type="button" disabled={enCours} onClick={() => changer(b.etat)} className={classePetitBouton}>
              {b.libelle}
            </button>
          ))}
        </div>
      ) : null}
      <Suppression id={id} titre={titre} moderation={!mienne} />
      {erreur ? <p role="alert" className="text-sm text-kl-danger">{erreur}</p> : null}
    </div>
  );
}

function Suppression({ id, titre, moderation }: { id: string; titre: string; moderation: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  function confirmer() {
    setErreur(null);
    demarrer(async () => {
      const r = await supprimerAnnonce(id);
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
      <AlertDialog.Trigger className={cn(classePetitBoutonDanger, "self-start")}>
        {moderation ? "Retirer l'annonce (modération)" : "Supprimer l'annonce"}
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={classeFond} />
        <AlertDialog.Popup className={classeFenetre}>
          <AlertDialog.Title className={classeSection}>Supprimer « {titre} » ?</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-muted-foreground">
            {moderation
              ? "L'annonce et ses photos disparaissent pour tout le monde. Ce retrait est inscrit au journal du CSE."
              : "L'annonce et ses photos disparaissent pour tout le monde. Cette action est définitive."}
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
