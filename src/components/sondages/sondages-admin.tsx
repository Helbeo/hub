"use client";

// Gestion des sondages (migration 28) : formulaire de l'admin (créer, modifier), clôture /
// réouverture, et suppression avec confirmation. Les choix sont figés dès le premier vote
// (la base le vérifie aussi : save_poll).
import { startTransition, useActionState, useState, useTransition } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Plus, X } from "lucide-react";
import { changerCloture, enregistrerSondage, supprimerSondage, type ResultatSondage } from "@/app/(modules)/sondages/admin/actions";
import { classeBoutonDanger, classeFenetre, classeFond, classePetitBouton, classePetitBoutonDanger } from "@/components/admin/commun";
import { classeBouton, classeBoutonSecondaire, classeChamp, classeLibelle, classeSection } from "@/components/ecran-cse";
import { CHOIX_MAX, CHOIX_MAX_NB, CHOIX_MIN_NB, DESCRIPTION_MAX, QUESTION_MAX, type VisibiliteResultats } from "@/lib/sondages-regles";
import { cn } from "@/lib/utils";

export type ValeursSondage = {
  id: string;
  question: string;
  description: string;
  choix: string[];
  multiple: boolean;
  resultats: VisibiliteResultats;
  finLe: string;
  /** Des votes existent : choix et nombre de réponses figés. */
  verrouille: boolean;
};

const classeZone =
  "min-h-20 w-full min-w-0 resize-y rounded-kl-control border border-kl-line bg-kl-surface px-3 py-2.5 text-base leading-relaxed text-kl-text outline-none placeholder:text-kl-muted focus-visible:border-kl-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus";

const EXEMPLES = ["Bowling", "Karting", "Escape game"];

export function FormulaireSondage({ valeurs, minDate }: { valeurs: ValeursSondage | null; minDate: string }) {
  const [resultat, action, enCours] = useActionState<ResultatSondage, FormData>(enregistrerSondage, null);
  // Clés stables des lignes de choix (ajout et retrait sans mélanger les saisies).
  const [lignes, setLignes] = useState(() =>
    (valeurs?.choix ?? ["", ""]).map((texte, i) => ({ cle: i, texte })),
  );
  const [suivante, setSuivante] = useState(lignes.length);
  const verrouille = valeurs?.verrouille ?? false;

  function ajouter() {
    setLignes((l) => [...l, { cle: suivante, texte: "" }]);
    setSuivante((n) => n + 1);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const donnees = new FormData(e.currentTarget);
        startTransition(() => action(donnees));
      }}
      className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5"
      data-testid="formulaire-sondage"
    >
      {valeurs ? <input type="hidden" name="id" value={valeurs.id} /> : null}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="question-sondage" className={classeLibelle}>Question</label>
        <input
          id="question-sondage"
          name="question"
          required
          maxLength={QUESTION_MAX}
          defaultValue={valeurs?.question}
          placeholder="Ex. : Quelle sortie pour le mois de janvier ?"
          className={classeChamp}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="description-sondage" className={classeLibelle}>
          Précision <span className="font-normal text-kl-muted">(facultative)</span>
        </label>
        <textarea
          id="description-sondage"
          name="description"
          rows={2}
          maxLength={DESCRIPTION_MAX}
          defaultValue={valeurs?.description}
          placeholder="Budget, date prévue, ce qu'il faut savoir…"
          className={classeZone}
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className={cn(classeLibelle, "mb-1.5")}>
          Choix proposés <span className="font-normal text-kl-muted">({CHOIX_MIN_NB} à {CHOIX_MAX_NB})</span>
        </legend>
        {verrouille ? (
          <p className="text-sm text-kl-text-2" data-testid="choix-verrouilles">
            Des votes sont déjà enregistrés : les choix et le nombre de réponses ne peuvent plus changer.
          </p>
        ) : null}
        {lignes.map((l, i) => (
          <div key={l.cle} className="flex items-center gap-2">
            <input
              name="choix"
              aria-label={`Choix ${i + 1}`}
              required={i < CHOIX_MIN_NB}
              maxLength={CHOIX_MAX}
              readOnly={verrouille}
              value={l.texte}
              onChange={(e) => setLignes((ls) => ls.map((x) => (x.cle === l.cle ? { ...x, texte: e.target.value } : x)))}
              placeholder={EXEMPLES[i] ? `Ex. : ${EXEMPLES[i]}` : `Choix ${i + 1}`}
              className={cn(classeChamp, verrouille && "text-kl-text-2")}
            />
            {!verrouille && lignes.length > CHOIX_MIN_NB ? (
              <button
                type="button"
                onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))}
                aria-label={`Retirer le choix ${i + 1}`}
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-kl-control text-kl-muted hover:bg-kl-surface-2 hover:text-kl-text"
              >
                <X aria-hidden className="size-4" />
              </button>
            ) : null}
          </div>
        ))}
        {!verrouille && lignes.length < CHOIX_MAX_NB ? (
          <button type="button" onClick={ajouter} className={cn(classePetitBouton, "self-start")}>
            <Plus aria-hidden className="size-4" />
            Ajouter un choix
          </button>
        ) : null}
      </fieldset>

      <label className={cn("flex items-start gap-3 rounded-kl-control border border-kl-line p-3", verrouille && "opacity-60")}>
        {/* Case figée après un vote : la valeur part quand même (champ caché), la base revérifie. */}
        {verrouille && valeurs?.multiple ? <input type="hidden" name="multiple" value="on" /> : null}
        <input
          type="checkbox"
          name={verrouille ? undefined : "multiple"}
          defaultChecked={valeurs?.multiple ?? false}
          disabled={verrouille}
          className="mt-1 size-4"
          data-testid="case-multiple"
        />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">Plusieurs réponses possibles</span>
          <span className="text-sm text-kl-text-2">Chaque salarié peut cocher plusieurs choix (ex. : les thèmes qui lui plaisent).</span>
        </span>
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className={cn(classeLibelle, "mb-1.5")}>Résultats pour les salariés</legend>
        <label className="flex items-start gap-3 rounded-kl-control border border-kl-line p-3">
          <input type="radio" name="resultats" value="apres_vote" defaultChecked={(valeurs?.resultats ?? "apres_vote") === "apres_vote"} className="mt-1 size-4" />
          <span className="flex flex-col gap-0.5">
            <span className="font-medium">Après avoir voté</span>
            <span className="text-sm text-kl-text-2">Chacun découvre les tendances une fois son vote fait.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-kl-control border border-kl-line p-3">
          <input type="radio" name="resultats" value="a_la_cloture" defaultChecked={valeurs?.resultats === "a_la_cloture"} className="mt-1 size-4" data-testid="resultats-cloture" />
          <span className="flex flex-col gap-0.5">
            <span className="font-medium">À la clôture seulement</span>
            <span className="text-sm text-kl-text-2">Pour garder la surprise (cadeau de Noël…). Vous, vous les voyez toujours.</span>
          </span>
        </label>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="fin-sondage" className={classeLibelle}>
          Dernier jour de vote <span className="font-normal text-kl-muted">(facultatif)</span>
        </label>
        <input id="fin-sondage" name="fin" type="date" min={valeurs ? undefined : minDate} defaultValue={valeurs?.finLe} className={cn(classeChamp, "sm:w-56")} aria-describedby="aide-fin" />
        <p id="aide-fin" className="text-xs text-kl-muted">Le vote ferme le soir de ce jour, à minuit. Sans date, vous clôturez le sondage vous-même.</p>
      </div>

      <p className="text-xs text-kl-muted">Vote secret : vous voyez le nombre de voix par choix, jamais qui a voté quoi.</p>

      {resultat && !resultat.ok ? <p role="alert" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-danger">{resultat.erreur}</p> : null}
      {resultat?.ok ? (
        <p role="status" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm" data-testid="sondage-resultat">
          Sondage enregistré.
        </p>
      ) : null}

      <button type="submit" disabled={enCours} className={cn(classeBouton, "sm:w-auto sm:self-start sm:px-8")}>
        {enCours ? "Enregistrement…" : valeurs ? "Enregistrer les modifications" : "Publier le sondage"}
      </button>
    </form>
  );
}

/** « Clore le sondage » / « Rouvrir le sondage ». */
export function BoutonCloture({ id, ouvert }: { id: string; ouvert: boolean }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={enCours}
        onClick={() => {
          setErreur(null);
          demarrer(async () => {
            const r = await changerCloture(id, ouvert);
            if (!r.ok) setErreur(r.erreur);
          });
        }}
        className={cn(classeBoutonSecondaire, "h-10 w-auto self-start px-5 text-sm")}
      >
        {ouvert ? "Clore le sondage" : "Rouvrir le sondage"}
      </button>
      {erreur ? <p role="alert" className="text-sm text-kl-danger">{erreur}</p> : null}
    </div>
  );
}

export function SuppressionSondage({ id, question, votants }: { id: string; question: string; votants: number }) {
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  function confirmer() {
    setErreur(null);
    demarrer(async () => {
      const r = await supprimerSondage(id);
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
      <AlertDialog.Trigger className={cn(classePetitBoutonDanger, "self-start")}>Supprimer le sondage</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={classeFond} />
        <AlertDialog.Popup className={classeFenetre}>
          <AlertDialog.Title className={classeSection}>Supprimer « {question} » ?</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-muted-foreground">
            Le sondage disparaît pour tout le monde
            {votants > 0 ? `, avec les votes de ${votants} personne${votants > 1 ? "s" : ""}` : ""}. Cette action est définitive.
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
