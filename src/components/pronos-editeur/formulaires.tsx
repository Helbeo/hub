"use client";

// Formulaires du calendrier commun des matchs (P6). Les actions revérifient tout et la base a le
// dernier mot (migration 15) : ces formulaires affichent son verdict, sans perdre la saisie.
import { deplacerMatch, enregistrerAffiche, enregistrerStatut } from "@/app/plateforme/(espace)/pronos/actions";
import type { ResultatAdmin } from "@/app/(modules)/pronos/admin/actions";
import { classePetitBouton } from "@/components/admin/commun";
import { Message, classeChamp, classeLibelle } from "@/components/ecran-cse";
import { useFormulaire } from "@/components/pronos-admin/use-formulaire";
import { LIBELLE_STATUT_MATCH, STATUTS_CALENDRIER, type StatutMatch } from "@/lib/pronos-editeur-regles";
import { cn } from "@/lib/utils";

function Retour({ resultat }: { resultat: ResultatAdmin }) {
  if (!resultat) return null;
  return resultat.ok ? <Message>{resultat.message}</Message> : <Message type="erreur">{resultat.erreur}</Message>;
}

function Champ({ libelle, children }: { libelle: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className={classeLibelle}>{libelle}</span>
      {children}
    </label>
  );
}

export function FormulaireStatut({ match, statut }: { match: string; statut: StatutMatch }) {
  const [resultat, onSubmit, enCours] = useFormulaire(enregistrerStatut);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" data-testid="formulaire-statut">
      <input type="hidden" name="match" value={match} />
      <Champ libelle="Statut">
        <select name="statut" defaultValue={statut} className={classeChamp}>
          {STATUTS_CALENDRIER.map((s) => (
            <option key={s} value={s}>{LIBELLE_STATUT_MATCH[s]}</option>
          ))}
        </select>
      </Champ>
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={cn(classePetitBouton, "self-start")}>{enCours ? "…" : "Enregistrer le statut"}</button>
    </form>
  );
}

export function FormulaireCoupEnvoi({ match, valeur }: { match: string; valeur: string }) {
  const [resultat, onSubmit, enCours] = useFormulaire(deplacerMatch);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" data-testid="formulaire-coup-envoi">
      <input type="hidden" name="match" value={match} />
      <Champ libelle="Nouveau coup d'envoi (heure de Paris)">
        <input type="datetime-local" name="coup_envoi" required defaultValue={valeur} className={classeChamp} />
      </Champ>
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={cn(classePetitBouton, "self-start")}>{enCours ? "…" : "Déplacer le match"}</button>
    </form>
  );
}

export function FormulaireAffiche({
  match,
  domicile,
  exterieur,
  equipes,
}: {
  match: string;
  domicile: string | null;
  exterieur: string | null;
  equipes: readonly { id: string; name: string }[];
}) {
  const [resultat, onSubmit, enCours] = useFormulaire(enregistrerAffiche);
  const liste = (
    <>
      <option value="">À déterminer</option>
      {equipes.map((e) => (
        <option key={e.id} value={e.id}>{e.name}</option>
      ))}
    </>
  );
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" data-testid="formulaire-affiche">
      <input type="hidden" name="match" value={match} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Champ libelle="Équipe à domicile">
          <select name="domicile" defaultValue={domicile ?? ""} className={classeChamp}>{liste}</select>
        </Champ>
        <Champ libelle="Équipe à l'extérieur">
          <select name="exterieur" defaultValue={exterieur ?? ""} className={classeChamp}>{liste}</select>
        </Champ>
      </div>
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={cn(classePetitBouton, "self-start")}>{enCours ? "…" : "Enregistrer l'affiche"}</button>
    </form>
  );
}
