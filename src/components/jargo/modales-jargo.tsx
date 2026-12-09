"use client";

// Fenêtres de JARGO : « Comment jouer ? » (règles et exemples) et « Statistiques » (parties
// du joueur). Élément <dialog> natif : focus gardé dans la fenêtre, Échap pour fermer,
// clic à côté pour fermer, fond de l'écran inerte.
import { useEffect, useRef, type ReactNode } from "react";
import { Skull, X } from "lucide-react";
import { ESSAIS_MAX, type Couleur, type StatsJargo } from "@/lib/jargo-regles";
import { cn } from "@/lib/utils";

/** Fond d'une case ou d'une touche selon sa couleur (même rendu que la grille). */
export const FOND: Record<Couleur, string> = {
  bien: "border-jg-bien bg-jg-bien text-jg-on-bien",
  mal: "border-jg-mal bg-jg-mal text-jg-on-mal",
  absente: "border-jg-absente bg-jg-absente text-jg-on-absente",
};
export const LIBELLE: Record<Couleur, string> = { bien: "bien placée", mal: "mal placée", absente: "absente" };

export function Modale({
  ouverte,
  titre,
  onFermer,
  testId,
  children,
}: {
  ouverte: boolean;
  titre: string;
  onFermer: () => void;
  testId: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (ouverte && !d.open) d.showModal();
    if (!ouverte && d.open) d.close();
  }, [ouverte]);
  const idTitre = `${testId}-titre`;
  return (
    <dialog
      ref={ref}
      aria-labelledby={idTitre}
      data-testid={testId}
      onClose={onFermer}
      // Clic sur le fond (hors du contenu) : fermer.
      onClick={(e) => {
        if (e.target === e.currentTarget) onFermer();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-kl-panel border border-kl-line bg-kl-surface p-0 text-kl-text backdrop:bg-kl-bg/80"
    >
      <div className="flex flex-col gap-5 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id={idTitre} className="font-display text-[24px] leading-[1.2] font-extrabold">
            {titre}
          </h2>
          <button
            type="button"
            onClick={onFermer}
            aria-label="Fermer"
            className="flex size-9 items-center justify-center rounded-kl-control bg-kl-surface-2 text-kl-text transition-colors hover:bg-kl-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Mot d'exemple : une seule case colorée, les autres neutres. */
function Exemple({ mot, index, couleur }: { mot: string; index: number; couleur: Couleur }) {
  return (
    <div role="img" aria-label={`${mot} : ${mot[index]}, ${LIBELLE[couleur]}`} className="flex gap-1.5">
      {[...mot].map((lettre, i) => (
        <span
          key={i}
          aria-hidden
          className={cn(
            "flex size-10 items-center justify-center rounded-kl-control border-2 font-display text-[20px] leading-none font-extrabold",
            i === index ? FOND[couleur] : "border-kl-muted text-kl-text",
          )}
        >
          {lettre}
        </span>
      ))}
    </div>
  );
}

export function CommentJouer({ ouverte, onFermer }: { ouverte: boolean; onFermer: () => void }) {
  return (
    <Modale ouverte={ouverte} onFermer={onFermer} titre="Comment jouer ?" testId="jargo-regles">
      <div className="flex flex-col gap-3 text-sm leading-relaxed text-kl-text-2">
        <p>
          Ce jeu reprend le même principe que le <strong className="text-kl-text">Wordle</strong>, mais en français.
        </p>
        <p>Chaque jour, un mot de 5 lettres est choisi au hasard. Vous devez le deviner en 6 essais.</p>
        <p>
          À chaque essai, les lettres du mot que vous avez proposé changent de couleur selon que vous êtes plus ou
          moins proche de le trouver.
        </p>
      </div>
      <div className="flex flex-col gap-4 text-sm text-kl-text-2">
        <div className="flex flex-col gap-2">
          <Exemple mot="FRUIT" index={0} couleur="bien" />
          <p>
            La lettre <strong className="text-kl-text">F</strong> est dans le mot, à la bonne place.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Exemple mot="POCHE" index={2} couleur="mal" />
          <p>
            La lettre <strong className="text-kl-text">C</strong> est dans le mot, mais pas à la bonne place.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Exemple mot="SOEUR" index={4} couleur="absente" />
          <p>
            La lettre <strong className="text-kl-text">R</strong> n&apos;est pas dans le mot.
          </p>
        </div>
      </div>
      <p className="text-sm text-kl-muted">Les accents ne comptent pas&nbsp;: «&nbsp;é&nbsp;» se tape «&nbsp;E&nbsp;». Un nouveau mot chaque jour à minuit.</p>
    </Modale>
  );
}

export function Statistiques({
  ouverte,
  onFermer,
  stats,
  essaisDuJour,
}: {
  ouverte: boolean;
  onFermer: () => void;
  stats: StatsJargo;
  /** Résultat du jour à mettre en avant : nombre d'essais si gagné, 0 si perdu, null si en cours. */
  essaisDuJour: number | null;
}) {
  return (
    <Modale ouverte={ouverte} onFermer={onFermer} titre="Statistiques" testId="jargo-stats">
      <Chiffres stats={stats} />
      <div className="flex flex-col gap-3">
        <h3 className="font-display text-[20px] leading-[1.2] font-bold">Performances</h3>
        <Barres
          repartition={stats.repartition}
          echecs={stats.echecs}
          surligne={essaisDuJour}
          libelle={`Répartition des victoires par nombre d'essais (sur ${ESSAIS_MAX})`}
        />
      </div>
    </Modale>
  );
}

/** Les 4 chiffres du joueur : parties, % de victoires, série actuelle, meilleure série. */
export function Chiffres({ stats }: { stats: StatsJargo }) {
  const chiffres = [
    { valeur: stats.parties, libelle: "Parties" },
    { valeur: stats.pourcentage, libelle: "Victoires (%)" },
    { valeur: stats.serieActuelle, libelle: "Série actuelle" },
    { valeur: stats.meilleureSerie, libelle: "Meilleure série" },
  ];
  return (
    <dl className="grid grid-cols-4 gap-2">
      {chiffres.map((c) => (
        <div key={c.libelle} className="flex flex-col-reverse items-center justify-end gap-1 rounded-kl-control bg-kl-bg px-1 py-3 text-center">
          <dt className="text-[12px] leading-tight text-kl-text-2">{c.libelle}</dt>
          <dd className="font-display text-[28px] leading-none font-extrabold text-jg-bien">{c.valeur}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Répartition des résultats : une barre par nombre d'essais (1 à 6) et une pour les échecs.
 * `surligne` : barre mise en avant (nombre d'essais, 0 = échec, null = aucune).
 * Sert aux statistiques du joueur et à celles du CSE (J2).
 */
export function Barres({
  repartition,
  echecs,
  surligne,
  libelle,
}: {
  repartition: readonly number[];
  echecs: number;
  surligne: number | null;
  libelle: string;
}) {
  const lignes = [
    ...repartition.map((n, i) => ({ cle: String(i + 1), etiquette: <>{i + 1}</>, nom: `${i + 1} essai${i ? "s" : ""}`, n, jour: surligne === i + 1 })),
    { cle: "echec", etiquette: <Skull aria-hidden className="size-4" />, nom: "Échecs", n: echecs, jour: surligne === 0 },
  ];
  const max = Math.max(1, ...lignes.map((l) => l.n));
  return (
    <ul aria-label={libelle} className="flex flex-col gap-1.5">
      {lignes.map((l) => (
        <li key={l.cle} aria-label={`${l.nom} : ${l.n}`} className="flex items-center gap-2 text-sm font-semibold">
          <span aria-hidden className="flex w-4 justify-center">{l.etiquette}</span>
          <span aria-hidden className="flex flex-1">
            <span
              style={{ width: `${Math.max(8, (l.n / max) * 100)}%` }}
              className={cn(
                "flex min-w-7 justify-end rounded-[4px] px-2 py-0.5 text-[12px]",
                l.jour ? "bg-jg-bien text-jg-on-bien" : "bg-kl-line-strong text-kl-text",
              )}
            >
              {l.n}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
