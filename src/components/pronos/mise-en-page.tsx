// Mise en page des écrans salarié de PRONOS sur ordinateur (P9, à l'instar de JARGO J2).
// Sur grand écran (`lg`, ≥ 1024 px) : l'en-tête sur toute la largeur, puis deux colonnes,
// le contenu principal à gauche et un panneau latéral à droite (classement, chiffres…).
// Sur téléphone : rien ne change. Les deux colonnes s'effacent (`display: contents`) et
// chaque bloc garde sa place d'avant grâce à `max-lg:order-*` (posé par la page).
// Les encarts « en plus » (bilan, podium…) n'apparaissent que sur ordinateur (`hidden lg:flex`).
// Composants serveur, sans lecture.
import type { ReactNode } from "react";
import { rangCourt } from "@/lib/pronos-regles";
import type { LigneAffichee } from "@/components/pronos/tableau-classement";
import { cn } from "@/lib/utils";

/** Conteneur de page : une colonne sur téléphone, en-tête + deux colonnes sur ordinateur. */
export function Colonnes({ testId, children }: { testId?: string; children: ReactNode }) {
  return (
    <section
      data-testid={testId}
      className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-x-10 lg:gap-y-8"
    >
      {children}
    </section>
  );
}

/** En-tête de page : toute la largeur sur ordinateur. */
export function EnTetePage({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-2 lg:col-span-2">{children}</div>;
}

/** Colonne principale (gauche). */
export function Principal({ children }: { children: ReactNode }) {
  return <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-8">{children}</div>;
}

/** Panneau latéral (droite), qui reste visible au défilement sur ordinateur. */
export function Lateral({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <aside aria-label={titre} data-testid="pronos-lateral" className="contents lg:sticky lg:top-24 lg:flex lg:flex-col lg:gap-5">
      {children}
    </aside>
  );
}

/** Encart du panneau latéral, réservé à l'ordinateur (contenu « en plus »). */
export function Encart({ titre, testId, children }: { titre: string; testId?: string; children: ReactNode }) {
  return (
    <section data-testid={testId} className="hidden flex-col gap-3 rounded-kl-control bg-kl-surface-2 p-4 lg:flex">
      <h2 className="font-display text-[18px] leading-[1.2] font-bold text-kl-text">{titre}</h2>
      {children}
    </section>
  );
}

/** Petits chiffres clés (rang, points…) en tuiles. */
export function Chiffres({ items, colonnes = 2 }: { items: readonly { libelle: string; valeur: ReactNode }[]; colonnes?: 2 | 3 }) {
  return (
    <dl className={cn("grid gap-2 text-center", colonnes === 3 ? "grid-cols-3" : "grid-cols-2")}>
      {items.map((c) => (
        <div key={c.libelle} className="flex flex-col-reverse rounded-kl-control bg-kl-surface px-2 py-2.5">
          <dt className="text-xs text-kl-muted">{c.libelle}</dt>
          <dd className="font-display text-lg leading-tight font-bold tabular-nums">{c.valeur}</dd>
        </div>
      ))}
    </dl>
  );
}

const pts = (n: number) => `${n} pt${n > 1 ? "s" : ""}`;

/**
 * Ma position dans un classement (concours ou ligue) : rang, points, écart avec le premier
 * et avec le participant juste devant. Rien si l'utilisateur n'est pas classé.
 */
export function MaPosition({ lignes, titre = "Ma position" }: { lignes: readonly LigneAffichee[]; titre?: string }) {
  const i = lignes.findIndex((l) => l.moi);
  if (i < 0) return null;
  const moi = lignes[i];
  const premier = lignes[0];
  const devant = lignes.slice(0, i).reverse().find((l) => l.points > moi.points);
  return (
    <Encart titre={titre} testId="ma-position">
      <Chiffres
        items={[
          { libelle: "Rang", valeur: rangCourt(moi.rang) },
          { libelle: "Points", valeur: moi.points },
        ]}
      />
      <p className="text-sm text-kl-text-2">
        {moi.rang === 1
          ? lignes.length > 1
            ? "Vous êtes en tête. Gardez le rythme !"
            : "Vous êtes seul au classement pour le moment."
          : `${pts(premier.points - moi.points)} de retard sur la tête${devant ? `, ${pts(devant.points - moi.points)} sur ${devant.nom}` : ""}.`}
      </p>
    </Encart>
  );
}

/** Les trois premiers d'un classement. */
export function Podium({ lignes }: { lignes: readonly LigneAffichee[] }) {
  const podium = lignes.filter((l) => l.rang <= 3).slice(0, 3);
  if (podium.length === 0) return null;
  return (
    <Encart titre="Podium" testId="podium">
      <ol className="flex flex-col gap-2">
        {podium.map((l) => (
          <li key={l.participantId} className={cn("flex items-center gap-3 rounded-kl-control bg-kl-surface px-3 py-2 text-sm", l.moi && "font-semibold")}>
            <span
              aria-hidden
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold",
                l.rang === 1 ? "bg-kl-accent text-kl-on-accent" : "bg-kl-surface-2 text-kl-text",
              )}
            >
              {l.rang}
            </span>
            <span className="min-w-0 flex-1 truncate">
              <span className="sr-only">{rangCourt(l.rang)} : </span>
              {l.nom}
              {l.moi ? " (moi)" : ""}
            </span>
            <span className="shrink-0 tabular-nums text-kl-text-2">{pts(l.points)}</span>
          </li>
        ))}
      </ol>
    </Encart>
  );
}

/** Règle de départage, rappelée à côté des classements. */
export function Departage() {
  return (
    <Encart titre="Comment on départage">
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-kl-text-2">
        <li>Les points</li>
        <li>Le nombre de scores exacts</li>
        <li>Le nombre de bons résultats</li>
        <li>La date d&apos;inscription au concours</li>
      </ol>
    </Encart>
  );
}
