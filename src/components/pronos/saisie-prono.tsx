"use client";

// Saisie d'un pronostic (P4a) : score avec − / +, choix unique, oui/non, nombre.
// « Enregistrer » appelle la base (save_prediction) ; au premier pronostic, ou après une
// nouvelle version du règlement, la fenêtre « Je participe » montre le règlement et
// demande de l'accepter, puis renvoie le pronostic avec la version acceptée.
import { useState, useTransition } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Minus, Plus } from "lucide-react";
import { enregistrerProno } from "@/app/(modules)/pronos/(salarie)/actions";
import { classeFenetre, classeFond } from "@/components/admin/commun";
import { classeBouton, classeBoutonSecondaire, classeChamp, classeSection } from "@/components/ecran-cse";
import { buttonVariants } from "@/components/ui/button";
import type { EntreeProno, PronoLu, TypeQuestion } from "@/lib/pronos-regles";
import { cn } from "@/lib/utils";

export type QuestionSaisie = {
  id: string;
  kind: TypeQuestion;
  choix: { id: string; label: string }[];
  /** Noms des équipes (questions de score). */
  domicile: string | null;
  exterieur: string | null;
};

type Valeur = { domicile: number; exterieur: number; choix: string | null; oui: boolean | null; nombre: string };

const classeRond = cn(buttonVariants({ variant: "outline", size: "icon" }), "rounded-kl-pill");

function Compteur({ libelle, valeur, changer }: { libelle: string; valeur: number; changer: (n: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="min-w-0 flex-1 truncate font-medium">{libelle}</span>
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" className={classeRond} aria-label={`${libelle} : un but de moins`} onClick={() => changer(Math.max(0, valeur - 1))} disabled={valeur <= 0}>
          <Minus aria-hidden />
        </button>
        <output className="w-8 text-center font-display text-2xl font-bold" aria-label={`${libelle} : buts`}>
          {valeur}
        </output>
        <button type="button" className={classeRond} aria-label={`${libelle} : un but de plus`} onClick={() => changer(Math.min(99, valeur + 1))} disabled={valeur >= 99}>
          <Plus aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function SaisieProno({
  question,
  prono,
  reglement,
  aAccepter,
}: {
  question: QuestionSaisie;
  prono: PronoLu | null;
  reglement: { version: number; body: string } | null;
  /** Version du règlement à accepter avant de pronostiquer, ou null si déjà acceptée. */
  aAccepter: number | null;
}) {
  const [v, setV] = useState<Valeur>({
    domicile: prono?.home_score ?? 0,
    exterieur: prono?.away_score ?? 0,
    choix: prono?.choice_id ?? null,
    oui: prono?.bool_value ?? null,
    nombre: prono?.number_value != null ? String(prono.number_value) : "",
  });
  const [message, setMessage] = useState<{ type: "ok" | "erreur"; texte: string } | null>(null);
  const [fenetre, setFenetre] = useState(false);
  const [accord, setAccord] = useState(false);
  const [enCours, demarrer] = useTransition();

  function entree(version?: number): EntreeProno | null {
    const base = { questionId: question.id, ...(version ? { reglement: version } : {}) };
    switch (question.kind) {
      case "score":
        return { ...base, type: "score", domicile: v.domicile, exterieur: v.exterieur };
      case "choix":
        return v.choix ? { ...base, type: "choix", choix: v.choix } : null;
      case "oui_non":
        return v.oui === null ? null : { ...base, type: "oui_non", valeur: v.oui };
      case "nombre": {
        const n = Number(v.nombre.replace(",", "."));
        return v.nombre.trim() === "" || !Number.isFinite(n) ? null : { ...base, type: "nombre", valeur: n };
      }
    }
  }

  function envoyer(version?: number) {
    const e = entree(version);
    if (!e) {
      setMessage({ type: "erreur", texte: "Choisissez une réponse." });
      return;
    }
    setMessage(null);
    demarrer(async () => {
      const r = await enregistrerProno(e);
      if (r.ok) {
        setFenetre(false);
        setMessage({ type: "ok", texte: "Pronostic enregistré." });
      } else if (r.reglementRequis && reglement) {
        setAccord(false);
        setFenetre(true);
      } else {
        setFenetre(false);
        setMessage({ type: "erreur", texte: r.erreur });
      }
    });
  }

  function valider() {
    // Règlement pas encore accepté : la fenêtre d'abord (la base le demanderait de toute façon).
    if (aAccepter !== null && reglement && !prono) {
      if (!entree()) return setMessage({ type: "erreur", texte: "Choisissez une réponse." });
      setAccord(false);
      setFenetre(true);
      return;
    }
    envoyer();
  }

  const changer = (p: Partial<Valeur>) => {
    setV((x) => ({ ...x, ...p }));
    setMessage(null);
  };

  return (
    <div className="flex flex-col gap-3" data-testid="saisie">
      {question.kind === "score" ? (
        <div className="flex flex-col gap-2">
          <Compteur libelle={question.domicile ?? "Domicile"} valeur={v.domicile} changer={(n) => changer({ domicile: n })} />
          <Compteur libelle={question.exterieur ?? "Extérieur"} valeur={v.exterieur} changer={(n) => changer({ exterieur: n })} />
        </div>
      ) : null}

      {question.kind === "choix" ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Votre réponse</legend>
          {question.choix.map((c) => (
            <label key={c.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-kl-control border border-kl-line px-3 has-checked:border-kl-accent">
              <input type="radio" name={`q-${question.id}`} value={c.id} checked={v.choix === c.id} onChange={() => changer({ choix: c.id })} />
              <span>{c.label}</span>
            </label>
          ))}
        </fieldset>
      ) : null}

      {question.kind === "oui_non" ? (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Votre réponse">
          {[true, false].map((b) => (
            <button
              key={String(b)}
              type="button"
              role="radio"
              aria-checked={v.oui === b}
              onClick={() => changer({ oui: b })}
              className={cn(buttonVariants({ variant: v.oui === b ? "secondary" : "outline" }), v.oui === b && "border-kl-accent")}
            >
              {b ? "Oui" : "Non"}
            </button>
          ))}
        </div>
      ) : null}

      {question.kind === "nombre" ? (
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-kl-text-2">Votre réponse (nombre)</span>
          <input inputMode="decimal" className={classeChamp} value={v.nombre} onChange={(e) => changer({ nombre: e.target.value })} />
        </label>
      ) : null}

      <button type="button" onClick={valider} disabled={enCours} className={cn(buttonVariants({ variant: "default" }), "w-full")}>
        {prono ? "Modifier mon prono" : "Enregistrer"}
      </button>
      {message ? (
        <p data-testid="message-saisie" role={message.type === "erreur" ? "alert" : "status"} className={cn("text-sm", message.type === "erreur" ? "text-kl-danger" : "text-kl-text-2")}>
          {message.texte}
        </p>
      ) : prono ? (
        <p className="text-xs text-kl-muted">Prono enregistré : modifiable jusqu&apos;à la clôture.</p>
      ) : null}

      {reglement ? (
        <Dialog.Root open={fenetre} onOpenChange={(o) => setFenetre(o)}>
          <Dialog.Portal>
            <Dialog.Backdrop className={classeFond} />
            <Dialog.Popup className={classeFenetre} data-testid="fenetre-participation">
              <Dialog.Title className={classeSection}>Je participe</Dialog.Title>
              <Dialog.Description className="text-sm text-kl-text-2">
                Concours gratuit, sans mise. Pour pronostiquer, lisez et acceptez le règlement (version {reglement.version}).
              </Dialog.Description>
              <div className="max-h-56 overflow-y-auto whitespace-pre-line rounded-kl-control bg-kl-surface-2 p-3 text-sm text-kl-text-2" data-testid="texte-reglement">
                {reglement.body}
              </div>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} className="mt-1" />
                <span>J&apos;accepte le règlement</span>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <Dialog.Close className={classeBoutonSecondaire}>Annuler</Dialog.Close>
                <button type="button" className={classeBouton} disabled={!accord || enCours} onClick={() => envoyer(reglement.version)}>
                  Je participe
                </button>
              </div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ) : null}
    </div>
  );
}
