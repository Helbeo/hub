"use client";

// Message du CSE (migration 21) : écrire, publier, remplacer ou retirer le bandeau de
// l'accueil. Un seul formulaire : « Publier » envoie le texte, « Retirer » l'efface.
import { useActionState, useState } from "react";
import { enregistrerAnnonce, type ResultatAnnonce } from "@/app/admin/annonce/actions";
import { classeBouton, classeBoutonSecondaire, classeLibelle, classeSection } from "@/components/ecran-cse";
import { ANNONCE_MAX, nettoyerAnnonce } from "@/lib/annonce-regles";
import { cn } from "@/lib/utils";

type Actuel = { message: string; majLe: string; detail: string } | null;

const classeZone =
  "min-h-32 w-full min-w-0 resize-y rounded-kl-control border border-kl-line bg-kl-surface px-3 py-2.5 text-base leading-relaxed text-kl-text outline-none placeholder:text-kl-muted focus-visible:border-kl-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus aria-invalid:border-kl-danger";

export function AnnonceAdmin({ actuel }: { actuel: Actuel }) {
  const [resultat, action, enCours] = useActionState<ResultatAnnonce, FormData>(enregistrerAnnonce, null);
  const [texte, setTexte] = useState(actuel?.message ?? "");
  // Message enregistré changé (publication, retrait) : le champ reprend sa valeur.
  const [reference, setReference] = useState(actuel?.majLe ?? null);
  if ((actuel?.majLe ?? null) !== reference) {
    setReference(actuel?.majLe ?? null);
    setTexte(actuel?.message ?? "");
  }

  const longueur = nettoyerAnnonce(texte).length;
  const tropLong = longueur > ANNONCE_MAX;
  const inchange = actuel !== null && nettoyerAnnonce(texte) === actuel.message;

  return (
    <section className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5">
      <div className="flex flex-col gap-1">
        <h2 className={classeSection}>{actuel ? "Message en cours" : "Aucun message"}</h2>
        <p className="text-sm text-kl-text-2" data-testid="annonce-etat">
          {actuel ? actuel.detail : "Le bandeau n'apparaît pas sur l'accueil."}
        </p>
      </div>
      <form action={action} className="flex flex-col gap-3">
        <label htmlFor="message-annonce" className={classeLibelle}>Message aux salariés</label>
        <textarea
          id="message-annonce"
          name="message"
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          rows={5}
          aria-invalid={tropLong || undefined}
          aria-describedby="compteur-annonce"
          placeholder="Ex. : Fermeture des locaux du CSE du 24 décembre au 2 janvier. Bonnes fêtes à tous !"
          className={classeZone}
        />
        <p id="compteur-annonce" className={cn("self-end text-xs", tropLong ? "text-kl-danger" : "text-kl-muted")}>
          {longueur} / {ANNONCE_MAX} caractères
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="submit"
            name="intention"
            value="publier"
            disabled={enCours || tropLong || longueur === 0 || inchange}
            className={cn(classeBouton, "sm:w-auto sm:px-8")}
          >
            {actuel ? "Mettre à jour le message" : "Publier sur l'accueil"}
          </button>
          {actuel ? (
            <button type="submit" name="intention" value="retirer" disabled={enCours} className={cn(classeBoutonSecondaire, "sm:w-auto sm:px-6")}>
              Retirer le message
            </button>
          ) : null}
        </div>
      </form>
      {resultat && !resultat.ok ? (
        <p role="alert" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-danger">{resultat.erreur}</p>
      ) : null}
      {resultat?.ok ? (
        <p role="status" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm" data-testid="annonce-resultat">
          {resultat.publiee ? "Message publié : il s'affiche sur l'accueil du CSE." : "Message retiré : le bandeau n'apparaît plus sur l'accueil."}
        </p>
      ) : null}
    </section>
  );
}
