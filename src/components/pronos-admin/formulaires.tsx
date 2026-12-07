"use client";

// Formulaires de l'administration des concours PRONOS (P5a). Les actions revérifient
// tout et la base a le dernier mot (fonctions de P3) : ces écrans n'affichent que son verdict.
import { useState, useTransition } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { changerStatut, creerConcours, modifierConcours, publierReglement, type ResultatAdmin } from "@/app/(modules)/pronos/admin/actions";
import { classeFenetre, classeFond, classeBoutonDanger } from "@/components/admin/commun";
import { cn } from "@/lib/utils";
import { useFormulaire } from "@/components/pronos-admin/use-formulaire";
import { Message, classeBouton, classeBoutonSecondaire, classeChamp, classeLibelle, classeSection } from "@/components/ecran-cse";

function Retour({ resultat }: { resultat: ResultatAdmin }) {
  if (!resultat) return null;
  return resultat.ok ? <Message>{resultat.message}</Message> : <Message type="erreur">{resultat.erreur}</Message>;
}

function Champ({ libelle, children, aide }: { libelle: string; children: React.ReactNode; aide?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className={classeLibelle}>{libelle}</span>
      {children}
      {aide ? <span className="text-xs text-kl-muted">{aide}</span> : null}
    </label>
  );
}

export type OptionCompetition = { id: string; libelle: string };

export function FormulaireNouveau({ competitions }: { competitions: readonly OptionCompetition[] }) {
  const [resultat, onSubmit, enCours] = useFormulaire(creerConcours);
  const [genre, setGenre] = useState<"evenement" | "quotidien">(competitions.length > 0 ? "evenement" : "quotidien");
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" data-testid="formulaire-nouveau">
      <fieldset className="flex flex-col gap-2">
        <legend className={classeLibelle}>Type de concours</legend>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="genre" value="evenement" checked={genre === "evenement"} onChange={() => setGenre("evenement")} className="mt-1" />
          <span>
            <span className="font-medium">Sur une compétition</span>
            <span className="block text-kl-muted">Tous les matchs du catalogue deviennent des questions.</span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="genre" value="quotidien" checked={genre === "quotidien"} onChange={() => setGenre("quotidien")} className="mt-1" />
          <span>
            <span className="font-medium">Questions libres</span>
            <span className="block text-kl-muted">Concours interne, sur n&apos;importe quel sujet : vos propres questions et vos propres matchs.</span>
          </span>
        </label>
      </fieldset>
      <Champ libelle="Titre">
        <input name="titre" required maxLength={120} className={classeChamp} placeholder="Ex. : Grand concours de l'été" />
      </Champ>
      {genre === "evenement" ? (
        competitions.length === 0 ? (
          <Message>Aucune compétition à venir dans le catalogue.</Message>
        ) : (
          <Champ libelle="Compétition">
            <select name="competition" required className={classeChamp} defaultValue="">
              <option value="" disabled>Choisir…</option>
              {competitions.map((c) => (
                <option key={c.id} value={c.id}>{c.libelle}</option>
              ))}
            </select>
          </Champ>
        )
      ) : null}
      <Champ
        libelle={genre === "evenement" ? "Clôture (facultative)" : "Clôture"}
        aide={genre === "evenement" ? "Heure de Paris. Par défaut : fin de la compétition." : "Heure de Paris. Après cette date, plus aucun prono."}
      >
        <input type="datetime-local" name="cloture" required={genre === "quotidien"} className={classeChamp} />
      </Champ>
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={classeBouton}>{enCours ? "Création…" : "Créer le brouillon"}</button>
    </form>
  );
}

export type ValeursReglages = {
  concours: string;
  brouillon: boolean;
  titre: string;
  cloture: string;
  resolution: string;
  pointsExact: number;
  pointsResultat: number;
  pointsEcart: number;
  defaut11: boolean;
  phases: { code: string; nom: string; coefficient: number }[];
};

export function FormulaireReglages({ v }: { v: ValeursReglages }) {
  const [resultat, onSubmit, enCours] = useFormulaire(modifierConcours);
  const fige = !v.brouillon;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" data-testid="formulaire-reglages">
      <input type="hidden" name="concours" value={v.concours} />
      <Champ libelle="Titre">
        <input name="titre" required maxLength={120} defaultValue={v.titre} className={classeChamp} />
      </Champ>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Champ libelle="Clôture" aide="Heure de Paris.">
          <input type="datetime-local" name="cloture" required defaultValue={v.cloture} className={classeChamp} />
        </Champ>
        <Champ libelle="Résultats définitifs" aide="Heure de Paris, après la clôture.">
          <input type="datetime-local" name="resolution" required defaultValue={v.resolution} className={classeChamp} />
        </Champ>
      </div>
      <fieldset className="flex flex-col gap-3" disabled={fige}>
        <legend className="mb-1 font-semibold">Barème</legend>
        {fige ? <p className="text-sm text-kl-muted" data-testid="bareme-fige">Barème figé : le concours est ouvert (les participants ont accepté un règlement qui le décrit).</p> : null}
        <div className="grid grid-cols-3 gap-3">
          <Champ libelle="Score exact">
            <input type="number" name="points_exact" min={0} max={100} step={1} required defaultValue={v.pointsExact} className={classeChamp} />
          </Champ>
          <Champ libelle="Bon résultat">
            <input type="number" name="points_outcome" min={0} max={100} step={1} required defaultValue={v.pointsResultat} className={classeChamp} />
          </Champ>
          <Champ libelle="Bon écart">
            <input type="number" name="points_goal_diff" min={0} max={100} step={1} required defaultValue={v.pointsEcart} className={classeChamp} />
          </Champ>
        </div>
        <p className="text-xs text-kl-muted">Bon écart : bonus quand le bon résultat a aussi le bon écart de buts, sur une victoire seulement.</p>
        {v.phases.length > 0 ? (
          <div className="flex flex-col gap-2">
            <span className={classeLibelle}>Coefficients par phase (1 à 10)</span>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {v.phases.map((p) => (
                <Champ key={p.code} libelle={p.nom}>
                  <input type="number" name={`coef_${p.code}`} min={1} max={10} step={1} required defaultValue={p.coefficient} className={classeChamp} />
                </Champ>
              ))}
            </div>
          </div>
        ) : null}
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="defaut_1_1" defaultChecked={v.defaut11} className="mt-1" />
          <span>Prono 1-1 par défaut pour un participant qui n&apos;a rien saisi au coup d&apos;envoi</span>
        </label>
      </fieldset>
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={classeBouton}>{enCours ? "Enregistrement…" : "Enregistrer les réglages"}</button>
    </form>
  );
}

export function FormulaireReglement({ concours, texte, version, ouvert }: { concours: string; texte: string; version: number | null; ouvert: boolean }) {
  const [resultat, onSubmit, enCours] = useFormulaire(publierReglement);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" data-testid="formulaire-reglement">
      <input type="hidden" name="concours" value={concours} />
      <Champ
        libelle={version ? `Règlement (version ${version} en vigueur)` : "Règlement (pas encore publié)"}
        aide={version ? "Publier une nouvelle version : chaque participant devra l'accepter à son prochain prono." : "Modèle à adapter, à faire relire (lots, données personnelles)."}
      >
        <textarea name="reglement" required rows={10} maxLength={50000} defaultValue={texte} className={cn(classeChamp, "h-auto min-h-48 py-2")} />
      </Champ>
      {ouvert && version ? <p className="text-xs text-kl-muted">Le concours est ouvert : les participants verront la nouvelle version au prochain prono.</p> : null}
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={classeBoutonSecondaire}>
        {enCours ? "Publication…" : version ? "Publier une nouvelle version" : "Publier le règlement"}
      </button>
    </form>
  );
}

export function BoutonStatut({ concours, statut }: { concours: string; statut: "ouvert" | "termine" }) {
  const [ouvert, setOuvert] = useState(false);
  const [resultat, setResultat] = useState<ResultatAdmin>(null);
  const [enCours, demarrer] = useTransition();
  const texte =
    statut === "ouvert"
      ? {
          bouton: "Ouvrir le concours",
          titre: "Ouvrir le concours ?",
          corps: "Les membres du CSE pourront pronostiquer. Le barème sera figé : il ne se modifiera plus.",
          valider: "Ouvrir",
        }
      : {
          bouton: "Terminer le concours",
          titre: "Terminer le concours ?",
          corps: "Plus aucun prono ni aucune modification. Le classement reste consultable. C'est définitif.",
          valider: "Terminer",
        };
  function valider() {
    demarrer(async () => {
      const r = await changerStatut(concours, statut);
      setResultat(r);
      if (r?.ok) setOuvert(false);
    });
  }
  return (
    <div className="flex flex-col gap-2">
      <AlertDialog.Root open={ouvert} onOpenChange={(o) => { setOuvert(o); setResultat(null); }}>
        <AlertDialog.Trigger className={statut === "ouvert" ? classeBouton : classeBoutonDanger}>{texte.bouton}</AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className={classeFond} />
          <AlertDialog.Popup className={classeFenetre} data-testid="confirmation-statut">
            <AlertDialog.Title className={classeSection}>{texte.titre}</AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted-foreground">{texte.corps}</AlertDialog.Description>
            {resultat && !resultat.ok ? <Message type="erreur">{resultat.erreur}</Message> : null}
            <div className="grid grid-cols-2 gap-2">
              <AlertDialog.Close className={classeBoutonSecondaire}>Annuler</AlertDialog.Close>
              <button type="button" onClick={valider} disabled={enCours} className={statut === "ouvert" ? classeBouton : classeBoutonDanger}>
                {enCours ? "…" : texte.valider}
              </button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
      {resultat?.ok ? <Message>{resultat.message}</Message> : null}
    </div>
  );
}
