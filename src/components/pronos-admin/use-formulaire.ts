"use client";

// Envoi d'un formulaire admin sans la remise à zéro automatique de React 19 :
// <form action={…}> vide tous les champs après l'envoi, y compris quand l'action
// refuse (l'admin perdrait sa saisie). Ici les champs restent tels quels ; seuls
// les formulaires d'ajout se vident, et seulement en cas de succès.
import { useState, useTransition } from "react";
import type { ResultatAdmin } from "@/app/(modules)/pronos/admin/actions";

export function useFormulaire(
  envoyer: (precedent: ResultatAdmin, donnees: FormData) => Promise<ResultatAdmin>,
  viderSiOk = false,
) {
  const [resultat, setResultat] = useState<ResultatAdmin>(null);
  const [enCours, demarrer] = useTransition();
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formulaire = e.currentTarget;
    const donnees = new FormData(formulaire);
    demarrer(async () => {
      const r = await envoyer(resultat, donnees);
      setResultat(r);
      if (r?.ok && viderSiOk) formulaire.reset();
    });
  }
  return [resultat, onSubmit, enCours] as const;
}
