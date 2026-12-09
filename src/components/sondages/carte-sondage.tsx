"use client";

// Un sondage sur l'écran salarié (migration 28) : question, état, choix à cocher (un seul
// ou plusieurs), « Voter » ; après le vote, résultats (si le sondage les montre après le
// vote) et « Modifier mon vote » / « Retirer mon vote » tant qu'il est ouvert. La base
// décide de tout ; son message s'affiche en cas de refus (sondage clos entre-temps…).
import { useState, useTransition } from "react";
import { Check, Lock, Users } from "lucide-react";
import { voter } from "@/app/(modules)/sondages/(salarie)/actions";
import { Resultats } from "@/components/sondages/resultats";
import { classeBouton, classeBoutonSecondaire } from "@/components/ecran-cse";
import { phraseEtat, phraseVotants, raisonResultatsCaches, type Sondage } from "@/lib/sondages-regles";
import { cn } from "@/lib/utils";

export function CarteSondage({ sondage }: { sondage: Sondage }) {
  const aVote = sondage.my_votes.length > 0;
  const [modifier, setModifier] = useState(false);
  const [choix, setChoix] = useState<string[]>(sondage.my_votes);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const saisie = sondage.open && (!aVote || modifier);
  const raison = raisonResultatsCaches(sondage);

  function cocher(id: string, coche: boolean) {
    setChoix((c) => (sondage.multiple ? (coche ? [...c, id] : c.filter((x) => x !== id)) : [id]));
  }

  function envoyer(liste: string[]) {
    setErreur(null);
    demarrer(async () => {
      const r = await voter(sondage.id, liste);
      if (!r.ok) return setErreur(r.erreur);
      setModifier(false);
      setChoix(liste);
    });
  }

  const nom = `choix-${sondage.id}`;
  return (
    <article className="flex flex-col gap-4 rounded-kl-panel border border-kl-line bg-kl-surface p-4 sm:p-5" data-testid="sondage">
      <header className="flex flex-col gap-1.5">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-kl-muted">
          <span className={cn("inline-flex items-center gap-1 font-medium", sondage.open ? "text-mod-sondages-text" : "text-kl-muted")} data-testid="etat-sondage">
            {sondage.open ? null : <Lock aria-hidden className="size-3.5" />}
            {phraseEtat(sondage)}
          </span>
          <span className="inline-flex items-center gap-1" data-testid="votants">
            <Users aria-hidden className="size-3.5" />
            {phraseVotants(sondage.voters)}
          </span>
        </p>
        <h3 className="font-display text-lg leading-snug font-bold break-words">{sondage.question}</h3>
        {sondage.description ? <p className="text-sm whitespace-pre-line text-kl-text-2">{sondage.description}</p> : null}
      </header>

      {saisie ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            envoyer(choix);
          }}
        >
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-sm text-kl-text-2">{sondage.multiple ? "Plusieurs réponses possibles" : "Une seule réponse"}</legend>
            {sondage.options.map((o) => {
              const coche = choix.includes(o.id);
              return (
                <label
                  key={o.id}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 rounded-kl-control border px-3 py-2.5 text-[15px] transition-colors",
                    coche ? "border-mod-sondages-2 bg-mod-sondages-soft" : "border-kl-line hover:bg-kl-surface-2",
                  )}
                >
                  <input
                    type={sondage.multiple ? "checkbox" : "radio"}
                    name={nom}
                    value={o.id}
                    checked={coche}
                    onChange={(e) => cocher(o.id, e.target.checked)}
                    className="size-4 shrink-0 accent-mod-sondages-2"
                  />
                  <span className="break-words">{o.label}</span>
                </label>
              );
            })}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={enCours || choix.length === 0} className={cn(classeBouton, "h-11 w-auto px-6 text-sm")}>
              {enCours ? "Envoi…" : aVote ? "Enregistrer mon vote" : "Voter"}
            </button>
            {modifier ? (
              <button
                type="button"
                onClick={() => {
                  setModifier(false);
                  setChoix(sondage.my_votes);
                  setErreur(null);
                }}
                className={cn(classeBoutonSecondaire, "h-11 w-auto px-5 text-sm")}
              >
                Annuler
              </button>
            ) : null}
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          {aVote && sondage.open ? (
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-hub-mint-text" data-testid="a-vote">
              <Check aria-hidden className="size-4" />
              Vous avez voté
            </p>
          ) : null}
          {raison ? (
            <p className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-text-2" data-testid="resultats-caches">{raison}</p>
          ) : (
            <Resultats options={sondage.options} votants={sondage.voters} mesChoix={sondage.my_votes} />
          )}
          {aVote && sondage.open ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setModifier(true)} disabled={enCours} className={cn(classeBoutonSecondaire, "h-10 w-auto px-4 text-sm")}>
                Modifier mon vote
              </button>
              <button type="button" onClick={() => envoyer([])} disabled={enCours} className={cn(classeBoutonSecondaire, "h-10 w-auto px-4 text-sm")}>
                Retirer mon vote
              </button>
            </div>
          ) : null}
        </div>
      )}

      {erreur ? <p role="alert" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-danger">{erreur}</p> : null}
    </article>
  );
}
