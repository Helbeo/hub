"use client";

// « Je m'inscris » / « Me désinscrire » d'un événement (migration 20). La base décide ;
// en cas de refus (inscriptions fermées entre-temps, événement commencé), son message
// s'affiche sous le bouton.
import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { changerInscription } from "@/app/actions";
import { classeBouton, classeBoutonSecondaire } from "@/components/ecran-cse";
import { cn } from "@/lib/utils";

export function BoutonInscription({ eventId, inscrit, ouvert, titre }: { eventId: string; inscrit: boolean; ouvert: boolean; titre: string }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function basculer(inscrire: boolean) {
    setErreur(null);
    demarrer(async () => {
      const r = await changerInscription(eventId, inscrire);
      if (!r.ok) setErreur(r.erreur);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {inscrit ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-hub-mint-text" data-testid="inscrit">
            <Check aria-hidden className="size-4" />
            Vous êtes inscrit
          </span>
          <button
            type="button"
            onClick={() => basculer(false)}
            disabled={enCours}
            aria-label={`Me désinscrire de « ${titre} »`}
            className={cn(classeBoutonSecondaire, "h-9 w-auto px-4 text-sm")}
          >
            Me désinscrire
          </button>
        </div>
      ) : ouvert ? (
        <button
          type="button"
          onClick={() => basculer(true)}
          disabled={enCours}
          aria-label={`M'inscrire à « ${titre} »`}
          className={cn(classeBouton, "h-10 w-auto self-start px-5 text-sm")}
        >
          Je m&apos;inscris
        </button>
      ) : null}
      {erreur ? <p role="alert" className="text-sm text-kl-danger">{erreur}</p> : null}
    </div>
  );
}
