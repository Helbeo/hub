"use client";

// Questions et participants d'un concours, côté admin (P5b). Les actions revérifient
// tout et la base a le dernier mot (fonctions de P3) : ces écrans affichent son verdict.
import { useState, useTransition } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import {
  ajouterMatch,
  ajouterQualif,
  ajouterQuestion,
  enregistrerScoreMatch,
  modifierQuestion,
  resoudreQuestion,
  type ResultatAdmin,
} from "@/app/(modules)/pronos/admin/actions";
import { classeBoutonDanger, classeFenetre, classeFond, classePetitBouton, classePetitBoutonDanger } from "@/components/admin/commun";
import { Message, classeBouton, classeBoutonSecondaire, classeChamp, classeLibelle, classeSection } from "@/components/ecran-cse";
import { LIBELLE_TYPE, type TypeLibre } from "@/lib/pronos-admin-regles";
import { cn } from "@/lib/utils";
import { useFormulaire } from "@/components/pronos-admin/use-formulaire";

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

/** Action directe (sans confirmation) : rétablir, ajouter les nouveaux matchs. */
export function BoutonAction({ libelle, action, principal = false }: { libelle: string; action: () => Promise<ResultatAdmin>; principal?: boolean }) {
  const [resultat, setResultat] = useState<ResultatAdmin>(null);
  const [enCours, demarrer] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={enCours}
        onClick={() => demarrer(async () => setResultat(await action()))}
        className={principal ? classeBoutonSecondaire : cn(classePetitBouton, "self-start")}
      >
        {enCours ? "…" : libelle}
      </button>
      <Retour resultat={resultat} />
    </div>
  );
}

/** Action après confirmation : annuler, supprimer, exclure. */
export function BoutonConfirme({
  libelle,
  titre,
  corps,
  valider,
  action,
}: {
  libelle: string;
  titre: string;
  corps: string;
  valider: string;
  action: () => Promise<ResultatAdmin>;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [resultat, setResultat] = useState<ResultatAdmin>(null);
  const [enCours, demarrer] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <AlertDialog.Root open={ouvert} onOpenChange={(o) => { setOuvert(o); setResultat(null); }}>
        <AlertDialog.Trigger className={cn(classePetitBoutonDanger, "self-start")}>{libelle}</AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className={classeFond} />
          <AlertDialog.Popup className={classeFenetre} data-testid="confirmation">
            <AlertDialog.Title className={classeSection}>{titre}</AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted-foreground">{corps}</AlertDialog.Description>
            {resultat && !resultat.ok ? <Message type="erreur">{resultat.erreur}</Message> : null}
            <div className="grid grid-cols-2 gap-2">
              <AlertDialog.Close className={classeBoutonSecondaire}>Annuler</AlertDialog.Close>
              <button
                type="button"
                disabled={enCours}
                className={classeBoutonDanger}
                onClick={() =>
                  demarrer(async () => {
                    const r = await action();
                    setResultat(r);
                    if (r?.ok) setOuvert(false);
                  })
                }
              >
                {enCours ? "…" : valider}
              </button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
      {resultat?.ok ? <Message>{resultat.message}</Message> : null}
    </div>
  );
}

export function FormulaireQuestion({ concours }: { concours: string }) {
  const [resultat, onSubmit, enCours] = useFormulaire(ajouterQuestion, true);
  const [genre, setGenre] = useState<TypeLibre>("oui_non");
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" data-testid="formulaire-question">
      <input type="hidden" name="concours" value={concours} />
      <Champ libelle="Type">
        <select name="genre" value={genre} onChange={(e) => setGenre(e.target.value as TypeLibre)} className={classeChamp}>
          {(Object.keys(LIBELLE_TYPE) as TypeLibre[]).map((t) => (
            <option key={t} value={t}>{LIBELLE_TYPE[t]}</option>
          ))}
        </select>
      </Champ>
      <Champ libelle="Question">
        <input name="libelle" required maxLength={200} className={classeChamp} placeholder="Ex. : Qui gagnera la finale ?" />
      </Champ>
      {genre === "choix" ? (
        <Champ libelle="Réponses proposées" aide="Une par ligne, de 2 à 50.">
          <textarea name="reponses" required rows={4} className={cn(classeChamp, "h-auto min-h-28 py-2")} />
        </Champ>
      ) : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Champ libelle="Clôture (facultative)" aide="Heure de Paris. Par défaut : clôture du concours.">
          <input type="datetime-local" name="cloture" className={classeChamp} />
        </Champ>
        <Champ libelle="Points">
          <input type="number" name="points" min={0} max={100} step={1} required defaultValue={3} className={classeChamp} />
        </Champ>
      </div>
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={classeBouton}>{enCours ? "Ajout…" : "Ajouter la question"}</button>
    </form>
  );
}

/** Match du CSE (P7) : deux équipes et le coup d'envoi ; le formulaire se vide après l'ajout, pour enchaîner. */
export function FormulaireMatch({ concours }: { concours: string }) {
  const [resultat, onSubmit, enCours] = useFormulaire(ajouterMatch, true);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" data-testid="formulaire-match">
      <input type="hidden" name="concours" value={concours} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Champ libelle="Équipe à domicile">
          <input name="domicile" required maxLength={60} className={classeChamp} placeholder="Ex. : Service compta" />
        </Champ>
        <Champ libelle="Équipe à l'extérieur">
          <input name="exterieur" required maxLength={60} className={classeChamp} placeholder="Ex. : Service informatique" />
        </Champ>
      </div>
      <Champ libelle="Coup d'envoi" aide="Heure de Paris. Les pronostics se verrouillent à ce moment-là.">
        <input type="datetime-local" name="coup_envoi" required className={classeChamp} />
      </Champ>
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={classeBoutonSecondaire}>{enCours ? "Ajout…" : "Ajouter le match"}</button>
    </form>
  );
}

export function FormulaireQualif({ concours, matchs }: { concours: string; matchs: readonly { id: string; libelle: string }[] }) {
  const [resultat, onSubmit, enCours] = useFormulaire(ajouterQualif, true);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" data-testid="formulaire-qualif">
      <input type="hidden" name="concours" value={concours} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_8rem]">
        <Champ libelle="Match à élimination directe">
          <select name="match" required defaultValue="" className={classeChamp}>
            <option value="" disabled>Choisir…</option>
            {matchs.map((m) => (
              <option key={m.id} value={m.id}>{m.libelle}</option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Points">
          <input type="number" name="points" min={0} max={100} step={1} required defaultValue={3} className={classeChamp} />
        </Champ>
      </div>
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={classeBoutonSecondaire}>{enCours ? "Ajout…" : "Ajouter « Qui se qualifie ? »"}</button>
    </form>
  );
}

export function FormulaireModifQuestion({ question, libelle, cloture, points }: { question: string; libelle: string; cloture: string | null; points: number }) {
  const [resultat, onSubmit, enCours] = useFormulaire(modifierQuestion);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" data-testid="formulaire-modif-question">
      <input type="hidden" name="question" value={question} />
      <Champ libelle="Question">
        <input name="libelle" required maxLength={200} defaultValue={libelle} className={classeChamp} />
      </Champ>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {cloture !== null ? (
          <Champ libelle="Clôture" aide="Heure de Paris.">
            <input type="datetime-local" name="cloture" required defaultValue={cloture} className={classeChamp} />
          </Champ>
        ) : (
          <p className="text-xs text-kl-muted sm:self-end">Clôture : au coup d&apos;envoi du match.</p>
        )}
        <Champ libelle="Points">
          <input type="number" name="points" min={0} max={100} step={1} required defaultValue={points} className={classeChamp} />
        </Champ>
      </div>
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={cn(classePetitBouton, "self-start")}>{enCours ? "…" : "Enregistrer"}</button>
    </form>
  );
}

export function FormulaireReponse({
  question,
  genre,
  choix,
  corriger,
  equipes = null,
}: {
  question: string;
  genre: TypeLibre;
  choix: readonly { id: string; label: string }[];
  corriger: boolean;
  equipes?: readonly [string, string] | null;
}) {
  const [resultat, onSubmit, enCours] = useFormulaire(resoudreQuestion);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" data-testid="formulaire-reponse">
      <input type="hidden" name="question" value={question} />
      {genre === "score" ? (
        <div className="grid grid-cols-2 gap-3">
          <Champ libelle={equipes?.[0] ?? "Domicile"}>
            <input type="number" name="domicile" min={0} max={200} step={1} required className={classeChamp} />
          </Champ>
          <Champ libelle={equipes?.[1] ?? "Extérieur"}>
            <input type="number" name="exterieur" min={0} max={200} step={1} required className={classeChamp} />
          </Champ>
        </div>
      ) : genre === "choix" ? (
        <Champ libelle="Bonne réponse">
          <select name="choix" required defaultValue="" className={classeChamp}>
            <option value="" disabled>Choisir…</option>
            {choix.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </Champ>
      ) : genre === "oui_non" ? (
        <fieldset className="flex gap-4">
          <legend className={cn(classeLibelle, "mb-1.5")}>Bonne réponse</legend>
          <label className="flex items-center gap-2 text-sm"><input type="radio" name="valeur" value="oui" required /> Oui</label>
          <label className="flex items-center gap-2 text-sm"><input type="radio" name="valeur" value="non" /> Non</label>
        </fieldset>
      ) : (
        <Champ libelle="Bonne réponse">
          <input name="nombre" inputMode="decimal" required className={classeChamp} />
        </Champ>
      )}
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={cn(classePetitBouton, "self-start")}>
        {enCours ? "…" : corriger ? "Corriger la bonne réponse" : "Enregistrer la bonne réponse"}
      </button>
    </form>
  );
}

/** Score d'un match du catalogue pour le concours du CSE (P7) ; prérempli avec le score en vigueur. */
export function FormulaireScoreMatch({
  question,
  domicile,
  exterieur,
  nomDomicile,
  nomExterieur,
}: {
  question: string;
  domicile: number | null;
  exterieur: number | null;
  nomDomicile: string;
  nomExterieur: string;
}) {
  const [resultat, onSubmit, enCours] = useFormulaire(enregistrerScoreMatch);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" data-testid="formulaire-score-match">
      <input type="hidden" name="question" value={question} />
      <div className="grid grid-cols-2 gap-3">
        <Champ libelle={nomDomicile}>
          <input type="number" name="domicile" min={0} max={200} step={1} required inputMode="numeric" defaultValue={domicile ?? ""} className={classeChamp} />
        </Champ>
        <Champ libelle={nomExterieur}>
          <input type="number" name="exterieur" min={0} max={200} step={1} required inputMode="numeric" defaultValue={exterieur ?? ""} className={classeChamp} />
        </Champ>
      </div>
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours} className={cn(classePetitBouton, "self-start")}>{enCours ? "…" : "Enregistrer le score"}</button>
    </form>
  );
}
