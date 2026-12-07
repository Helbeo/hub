"use client";

// Formulaires des mini-ligues (P8), réservés à l'admin du CSE. Les actions revérifient
// tout et la base a le dernier mot (migration 17) : ces écrans n'affichent que son verdict.
import { useMemo, useState } from "react";
import { ajouterMembresLigue, creerLigue, renommerLigue, type ResultatAdmin } from "@/app/(modules)/pronos/admin/actions";
import { Message, classeBoutonSecondaire, classeChamp, classeLibelle } from "@/components/ecran-cse";
import { useFormulaire } from "@/components/pronos-admin/use-formulaire";

function Retour({ resultat }: { resultat: ResultatAdmin }) {
  if (!resultat) return null;
  return resultat.ok ? <Message>{resultat.message}</Message> : <Message type="erreur">{resultat.erreur}</Message>;
}

export function FormulaireNouvelleLigue({ concours }: { concours: string }) {
  const [resultat, onSubmit, enCours] = useFormulaire(creerLigue, true);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" data-testid="formulaire-ligue">
      <input type="hidden" name="concours" value={concours} />
      <label className="flex flex-col gap-1.5">
        <span className={classeLibelle}>Nom de la ligue</span>
        <input name="nom" required maxLength={60} className={classeChamp} placeholder="Ex. : Service compta" />
      </label>
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={classeBoutonSecondaire}>{enCours ? "Création…" : "Créer la ligue"}</button>
    </form>
  );
}

export function FormulaireRenommerLigue({ ligue, nom }: { ligue: string; nom: string }) {
  const [resultat, onSubmit, enCours] = useFormulaire(renommerLigue);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" data-testid="formulaire-renommer-ligue">
      <input type="hidden" name="ligue" value={ligue} />
      <label className="flex flex-col gap-1.5">
        <span className={classeLibelle}>Nom</span>
        <input name="nom" required maxLength={60} defaultValue={nom} className={classeChamp} />
      </label>
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={classeBoutonSecondaire}>{enCours ? "Enregistrement…" : "Renommer"}</button>
    </form>
  );
}

export type ParticipantAjoutable = { id: string; nom: string };

/** Cases à cocher, avec un filtre par nom (les cases masquées restent cochées). */
export function FormulaireAjoutMembres({ ligue, participants }: { ligue: string; participants: readonly ParticipantAjoutable[] }) {
  const [resultat, onSubmit, enCours] = useFormulaire(ajouterMembresLigue, true);
  const [filtre, setFiltre] = useState("");
  const visibles = useMemo(() => {
    const f = filtre.trim().toLocaleLowerCase("fr");
    return new Set(participants.filter((p) => f === "" || p.nom.toLocaleLowerCase("fr").includes(f)).map((p) => p.id));
  }, [filtre, participants]);
  if (participants.length === 0) {
    return <p className="text-sm text-muted-foreground">Tous les participants actifs du concours sont déjà dans cette ligue.</p>;
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" data-testid="formulaire-membres">
      <input type="hidden" name="ligue" value={ligue} />
      {participants.length > 8 ? (
        <input
          type="search"
          value={filtre}
          onChange={(e) => setFiltre(e.target.value)}
          placeholder="Filtrer par nom"
          aria-label="Filtrer les participants par nom"
          className={classeChamp}
        />
      ) : null}
      <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto rounded-kl-control border border-kl-line p-2">
        {participants.map((p) => (
          <li key={p.id} hidden={!visibles.has(p.id)}>
            <label className="flex items-center gap-2 py-1 text-sm">
              <input type="checkbox" name="participant" value={p.id} />
              {p.nom}
            </label>
          </li>
        ))}
      </ul>
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={classeBoutonSecondaire}>{enCours ? "Ajout…" : "Ajouter à la ligue"}</button>
    </form>
  );
}
