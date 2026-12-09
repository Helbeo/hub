"use client";

// Boîte à idées (migration 27) : écran du module. Proposer une idée, soutenir celles des
// collègues (vote positif seulement, retirable), lire la réponse des élus ; les admins du
// CSE donnent un statut et une réponse, ou retirent une idée. La base décide de tout
// (src/app/(modules)/idees/actions.ts) ; l'écran se met à jour avec la fiche qu'elle renvoie.
// Charte : le corail de la brique (tokens --mod-idees-*) marque le soutien ; la couleur du
// CSE (accent) reste celle du bouton principal ; le cadre du HUB reste neutre.
import { useId, useState, useTransition, type FormEvent } from "react";
import { Lightbulb, MessageSquareReply, ThumbsUp, Trash2 } from "lucide-react";
import { changerStatut, proposerIdee, retirerIdee, soutenirIdee } from "@/app/(modules)/idees/actions";
import { classeBouton, classeBoutonSecondaire, classeChamp, classeLibelle, Message } from "@/components/ecran-cse";
import {
  dateCourte,
  DESCRIPTION_MAX,
  LIBELLES_STATUT,
  libelleSoutiens,
  REPONSE_MAX,
  soutienFerme,
  STATUTS,
  TITRE_MAX,
  trier,
  type Idee,
  type Statut,
  type Tri,
} from "@/lib/idees-regles";
import { cn } from "@/lib/utils";

const CARTE = "rounded-hub-card border border-hub-line bg-hub-surface shadow-hub";

export function BoiteIdees({ estAdmin, ideesInitiales }: { estAdmin: boolean; ideesInitiales: Idee[] }) {
  const [idees, setIdees] = useState(ideesInitiales);
  const [tri, setTri] = useState<Tri>("soutiens");

  const remplacer = (idee: Idee) => setIdees((liste) => liste.map((i) => (i.id === idee.id ? idee : i)));
  const ajouter = (idee: Idee) => setIdees((liste) => [idee, ...liste.filter((i) => i.id !== idee.id)]);
  const enlever = (id: string) => setIdees((liste) => liste.filter((i) => i.id !== id));
  const affichees = trier(idees, tri);

  return (
    <div className="flex flex-col gap-6" data-module="idees" data-testid="boite-idees">
      <header className="flex items-center gap-4">
        <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-linear-135 from-mod-idees to-mod-idees-2 text-mod-idees-on shadow-sm">
          <Lightbulb className="size-7" />
        </span>
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-[28px] leading-[1.1] font-extrabold tracking-[-0.02em] text-hub-text sm:text-[32px]">Boîte à idées</h1>
          <p className="text-sm text-hub-text-2">Proposez vos idées pour le CSE et soutenez celles de vos collègues.</p>
        </div>
      </header>

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-10">
        <aside className="lg:sticky lg:top-24 lg:order-2">
          <FormulaireIdee onAjout={ajouter} />
        </aside>

        <section aria-labelledby="titre-idees" className="flex min-w-0 flex-col gap-4 lg:order-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-3">
              <h2 id="titre-idees" className="font-display text-[22px] leading-[1.2] font-bold text-hub-text">Les idées</h2>
              <span className="rounded-kl-pill bg-hub-surface-2 px-2.5 py-0.5 text-xs font-medium text-hub-text-2" data-testid="nombre-idees">
                {idees.length}
              </span>
            </div>
            <div role="group" aria-label="Trier les idées" className="flex rounded-kl-pill border border-hub-line bg-hub-surface p-1 text-sm">
              {(
                [
                  ["soutiens", "Les plus soutenues"],
                  ["recentes", "Les plus récentes"],
                ] as const
              ).map(([valeur, libelle]) => (
                <button
                  key={valeur}
                  type="button"
                  aria-pressed={tri === valeur}
                  onClick={() => setTri(valeur)}
                  className={cn(
                    "min-h-9 rounded-kl-pill px-3 font-medium transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus",
                    tri === valeur ? "bg-hub-text text-hub-surface" : "text-hub-text-2 hover:text-hub-text",
                  )}
                >
                  {libelle}
                </button>
              ))}
            </div>
          </div>

          {affichees.length === 0 ? (
            <div className="flex items-center gap-4 rounded-hub-card border border-dashed border-hub-line-strong bg-hub-surface p-5 text-sm text-hub-text-2" data-testid="aucune-idee">
              <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-mod-idees-soft text-mod-idees-text">
                <Lightbulb className="size-5" />
              </span>
              Aucune idée pour l&apos;instant. Soyez le premier à en proposer une !
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {affichees.map((idee) => (
                <CarteIdee key={idee.id} idee={idee} estAdmin={estAdmin} onChange={remplacer} onRetrait={enlever} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function FormulaireIdee({ onAjout }: { onAjout: (idee: Idee) => void }) {
  const [titre, setTitre] = useState("");
  const [description, setDescription] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [merci, setMerci] = useState(false);
  const [enCours, demarrer] = useTransition();
  const id = useId();

  function envoyer(e: FormEvent) {
    e.preventDefault();
    setErreur(null);
    setMerci(false);
    demarrer(async () => {
      const r = await proposerIdee(titre, description);
      if (!r.ok) return setErreur(r.erreur);
      onAjout(r.idee);
      setTitre("");
      setDescription("");
      setMerci(true);
    });
  }

  return (
    <form onSubmit={envoyer} className={cn(CARTE, "flex flex-col gap-4 p-5 sm:p-6")} aria-labelledby={`${id}-titre`} data-testid="formulaire-idee">
      <h2 id={`${id}-titre`} className="font-display text-[20px] leading-[1.2] font-bold text-hub-text">Proposer une idée</h2>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-t`} className={classeLibelle}>Votre idée</label>
        <input
          id={`${id}-t`}
          value={titre}
          onChange={(e) => setTitre(e.target.value)}
          maxLength={TITRE_MAX}
          required
          placeholder="Ex. : un atelier cuisine le midi"
          className={classeChamp}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-d`} className={classeLibelle}>Détails (facultatif)</label>
        <textarea
          id={`${id}-d`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={DESCRIPTION_MAX}
          rows={4}
          aria-describedby={`${id}-compte`}
          className={cn(classeChamp, "h-auto min-h-24 resize-y leading-relaxed")}
        />
        <span id={`${id}-compte`} className="self-end text-xs text-hub-muted tabular-nums">
          {description.length} / {DESCRIPTION_MAX}
        </span>
      </div>
      {erreur ? <Message type="erreur">{erreur}</Message> : null}
      {merci ? <Message>Merci ! Votre idée est publiée : vos collègues peuvent la soutenir.</Message> : null}
      <button type="submit" disabled={enCours} className={classeBouton}>
        {enCours ? "Envoi…" : "Proposer mon idée"}
      </button>
      <p className="text-xs leading-relaxed text-hub-muted">Votre nom s&apos;affiche avec votre idée, pour tous les salariés du CSE.</p>
    </form>
  );
}

function PastilleStatut({ statut }: { statut: Statut }) {
  return (
    <span
      data-testid="statut-idee"
      className={cn(
        "inline-flex items-center rounded-kl-pill px-2.5 py-0.5 text-xs font-semibold",
        statut === "nouvelle" && "bg-hub-surface-2 text-hub-text-2",
        statut === "a_l_etude" && "border border-mod-idees-text/40 bg-hub-surface text-mod-idees-text",
        statut === "retenue" && "bg-mod-idees-soft text-mod-idees-text",
        statut === "realisee" && "bg-mod-idees-2 text-mod-idees-on",
        statut === "non_retenue" && "bg-hub-surface-2 text-hub-muted",
      )}
    >
      {LIBELLES_STATUT[statut]}
    </span>
  );
}

function CarteIdee({
  idee,
  estAdmin,
  onChange,
  onRetrait,
}: {
  idee: Idee;
  estAdmin: boolean;
  onChange: (idee: Idee) => void;
  onRetrait: (id: string) => void;
}) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const [enCours, demarrer] = useTransition();
  const idTitre = `idee-${idee.id}`;
  const ferme = soutienFerme(idee.status);
  const peutRetirer = estAdmin || (idee.mine && idee.status === "nouvelle");

  function soutenir() {
    setErreur(null);
    demarrer(async () => {
      const r = await soutenirIdee(idee.id, !idee.voted);
      if (r.ok) onChange(r.idee);
      else setErreur(r.erreur);
    });
  }

  function retirer() {
    setErreur(null);
    demarrer(async () => {
      const r = await retirerIdee(idee.id);
      if (r.ok) onRetrait(idee.id);
      else {
        setConfirmer(false);
        setErreur(r.erreur);
      }
    });
  }

  return (
    <li aria-labelledby={idTitre} className={cn(CARTE, "flex flex-col gap-3 p-4 sm:p-5")} data-testid="idee">
      <div className="flex items-start gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <PastilleStatut statut={idee.status} />
            {idee.mine ? <span className="text-xs font-semibold text-mod-idees-text">Votre idée</span> : null}
          </div>
          <h3 id={idTitre} className="font-display text-lg leading-tight font-bold break-words text-hub-text" data-testid="titre-idee">
            {idee.title}
          </h3>
          <p className="text-xs text-hub-muted">
            {idee.author ?? "Ancien membre"} · {dateCourte(idee.created_at)}
          </p>
        </div>
        <BoutonSoutien idee={idee} ferme={ferme} enCours={enCours} onClick={soutenir} />
      </div>

      {idee.description ? <p className="text-sm leading-relaxed break-words whitespace-pre-line text-hub-text-2">{idee.description}</p> : null}

      {idee.response ? (
        <div className="flex gap-2.5 rounded-kl-control bg-mod-idees-soft/60 px-3 py-2.5 text-sm" data-testid="reponse-idee">
          <MessageSquareReply aria-hidden className="mt-0.5 size-4 shrink-0 text-mod-idees-text" />
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-mod-idees-text">Réponse du CSE</span>
            <p className="leading-relaxed break-words whitespace-pre-line text-hub-text">{idee.response}</p>
          </div>
        </div>
      ) : null}

      {erreur ? <Message type="erreur">{erreur}</Message> : null}

      {estAdmin || peutRetirer ? (
        <div className="flex flex-col gap-3 border-t border-hub-line pt-3">
          {estAdmin ? <GestionAdmin idee={idee} onChange={onChange} /> : null}
          {peutRetirer ? (
            confirmer ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-hub-text-2">Retirer définitivement cette idée et ses soutiens ?</span>
                <button type="button" onClick={retirer} disabled={enCours} className={cn(classeBoutonSecondaire, "h-9 min-h-9 w-auto border-kl-danger/60 px-3 text-sm text-kl-danger")}>
                  Oui, retirer
                </button>
                <button type="button" onClick={() => setConfirmer(false)} className="min-h-9 px-2 text-sm text-hub-text-2 underline-offset-4 hover:underline">
                  Annuler
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmer(true)}
                aria-label={`Retirer l'idée « ${idee.title} »`}
                className="inline-flex min-h-9 items-center gap-1.5 self-start text-sm text-hub-text-2 underline-offset-4 hover:text-kl-danger hover:underline"
              >
                <Trash2 aria-hidden className="size-4" />
                Retirer l&apos;idée
              </button>
            )
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function BoutonSoutien({ idee, ferme, enCours, onClick }: { idee: Idee; ferme: boolean; enCours: boolean; onClick: () => void }) {
  const compte = (
    <span className="font-display text-lg leading-none font-extrabold tabular-nums" data-testid="soutiens">
      {idee.votes}
    </span>
  );
  // Sa propre idée, ou idée close sans son soutien : le total seul, sans bouton.
  if (idee.mine || (ferme && !idee.voted)) {
    return (
      <div className="flex min-w-16 shrink-0 flex-col items-center gap-1 rounded-2xl bg-hub-surface-2 px-3 py-2 text-hub-text-2" aria-label={libelleSoutiens(idee.votes)} role="img">
        <ThumbsUp aria-hidden className="size-4" />
        {compte}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={enCours || (ferme && !idee.voted)}
      aria-pressed={idee.voted}
      aria-label={idee.voted ? `Retirer mon soutien à « ${idee.title} » (${libelleSoutiens(idee.votes)})` : `Je soutiens « ${idee.title} » (${libelleSoutiens(idee.votes)})`}
      title={idee.voted ? "Retirer mon soutien" : "Je soutiens"}
      data-testid="bouton-soutien"
      className={cn(
        "flex min-w-16 shrink-0 flex-col items-center gap-1 rounded-2xl border px-3 py-2 transition-[transform,background-color,border-color] duration-150 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus active:scale-95 disabled:opacity-60",
        idee.voted
          ? "border-mod-idees-2 bg-mod-idees-2 text-mod-idees-on"
          : "border-mod-idees-text/30 bg-mod-idees-soft text-mod-idees-text hover:border-mod-idees-text",
      )}
    >
      <ThumbsUp aria-hidden className={cn("size-4", idee.voted && "fill-current")} />
      {compte}
    </button>
  );
}

function GestionAdmin({ idee, onChange }: { idee: Idee; onChange: (idee: Idee) => void }) {
  const [statut, setStatut] = useState<Statut>(idee.status);
  const [reponse, setReponse] = useState(idee.response ?? "");
  const [message, setMessage] = useState<{ type: "info" | "erreur"; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();
  const id = useId();

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    demarrer(async () => {
      const r = await changerStatut(idee.id, statut, reponse);
      if (!r.ok) return setMessage({ type: "erreur", texte: r.erreur });
      onChange(r.idee);
      setMessage({ type: "info", texte: "Enregistré." });
    });
  }

  return (
    <details className="group text-sm" data-testid="gestion-idee">
      <summary className="cursor-pointer font-medium text-hub-text underline-offset-4 hover:underline">Répondre ou changer le statut (admin)</summary>
      <form onSubmit={enregistrer} className="mt-3 flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-s`} className={classeLibelle}>Statut</label>
          <select id={`${id}-s`} value={statut} onChange={(e) => setStatut(e.target.value as Statut)} className={classeChamp}>
            {STATUTS.map((s) => (
              <option key={s} value={s}>{LIBELLES_STATUT[s]}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-r`} className={classeLibelle}>Réponse du CSE (facultatif)</label>
          <textarea
            id={`${id}-r`}
            value={reponse}
            onChange={(e) => setReponse(e.target.value)}
            maxLength={REPONSE_MAX}
            rows={3}
            className={cn(classeChamp, "h-auto min-h-20 resize-y leading-relaxed")}
          />
        </div>
        {message ? <Message type={message.type}>{message.texte}</Message> : null}
        <button type="submit" disabled={enCours} className={cn(classeBoutonSecondaire, "w-auto self-start px-5")}>
          Enregistrer
        </button>
      </form>
    </details>
  );
}
