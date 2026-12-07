"use client";

// Panneaux de JARGO (J2) : mot de la veille, le CSE aujourd'hui, mes statistiques, badges,
// et la comparaison aux autres en fin de partie. Données : jargo.get_summary (comptes et
// rangs du CSE seulement ; jamais la solution du jour ni un mot essayé).
// Sur ordinateur, ces panneaux encadrent le jeu ; sur téléphone, ils passent dessous.
import type { ReactNode } from "react";
import { CalendarCheck, CloudRain, Crown, Flame, Gem, Hourglass, Sunrise, Target, TrendingUp, Trophy, Zap, type LucideIcon } from "lucide-react";
import { Barres, Chiffres } from "@/components/jargo/modales-jargo";
import {
  BADGES,
  CODES_BADGES,
  ESSAIS_MAX,
  formaterJour,
  ordinal,
  phrasesComparaison,
  pluriel,
  type BadgeObtenu,
  type CodeBadge,
  type ResumeJargo,
  type ResumeJour,
  type StatsJargo,
} from "@/lib/jargo-regles";
import { cn } from "@/lib/utils";

const ICONES: Record<CodeBadge, LucideIcon> = {
  premier: Trophy,
  un_coup: Target,
  dernier_coup: Hourglass,
  pas_trouve: CloudRain,
  mieux_50: TrendingUp,
  mieux_90: Crown,
  deux_coups: Zap,
  seul: Gem,
  leve_tot: Sunrise,
  serie_3: Flame,
  serie_7: Flame,
  serie_30: Flame,
  fidele_10: CalendarCheck,
  fidele_50: CalendarCheck,
  fidele_100: CalendarCheck,
};

export function Carte({ titre, testId, className, children }: { titre: string; testId?: string; className?: string; children: ReactNode }) {
  return (
    <section data-testid={testId} className={cn("flex flex-col gap-3 rounded-kl-panel bg-kl-surface p-5", className)}>
      <h2 className="font-display text-[18px] leading-[1.2] font-bold">{titre}</h2>
      {children}
    </section>
  );
}

/** « 3 joueurs sur 4 l'ont trouvé ». */
function trouveSur(j: ResumeJour): string {
  if (j.finies === 0) return "Personne n'a fini de partie.";
  return `${j.trouve} joueur${j.trouve > 1 ? "s" : ""} sur ${j.finies} ${j.trouve > 1 ? "l'ont" : "l'a"} trouvé.`;
}

export function PanneauVeille({ hier }: { hier: ResumeJargo["hier"] }) {
  return (
    <Carte titre="Le mot d'hier" testId="jargo-veille">
      {hier ? (
        <>
          <p className="font-display text-[28px] leading-none font-extrabold tracking-[0.14em] text-kl-text">{hier.solution}</p>
          <p className="text-sm text-kl-text-2">{trouveSur(hier)}</p>
          {hier.moi ? (
            <p className="text-sm text-kl-text-2">
              Vous : {hier.moi.rang ? `${ordinal(hier.moi.rang)} à trouver` : "pas trouvé"}
              {hier.moi.mieuxQue !== null ? `, mieux que ${hier.moi.mieuxQue} % des joueurs` : ""}.
            </p>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-kl-muted">Pas de mot hier : personne n&apos;avait joué.</p>
      )}
    </Carte>
  );
}

export function PanneauAujourdhui({ jour }: { jour: ResumeJour }) {
  return (
    <Carte titre="Aujourd'hui dans le CSE" testId="jargo-aujourdhui">
      {jour.joueurs === 0 ? (
        <p className="text-sm text-kl-text-2">Personne n&apos;a encore joué. À vous d&apos;ouvrir le bal !</p>
      ) : (
        <dl className="grid grid-cols-2 gap-2">
          {[
            {
              valeur: jour.joueurs,
              libelle: jour.joueurs > 1 ? "Joueurs" : "Joueur",
            },
            {
              valeur: jour.trouve,
              libelle: jour.trouve > 1 ? "Ont trouvé" : "A trouvé",
            },
          ].map((c) => (
            <div key={c.libelle} className="flex flex-col-reverse items-center gap-1 rounded-kl-control bg-kl-bg px-1 py-3 text-center">
              <dt className="text-[12px] leading-tight text-kl-text-2">{c.libelle}</dt>
              <dd className="font-display text-[28px] leading-none font-extrabold text-jg-bien">{c.valeur}</dd>
            </div>
          ))}
        </dl>
      )}
      {jour.perdues > 0 ? (
        <p className="text-sm text-kl-muted">
          {pluriel(jour.perdues, "joueur")} {jour.perdues > 1 ? "n'ont" : "n'a"} pas trouvé.
        </p>
      ) : null}
    </Carte>
  );
}

export function PanneauStats({ stats, className }: { stats: StatsJargo; className?: string }) {
  return (
    <Carte titre="Mes statistiques" testId="jargo-mes-stats" className={className}>
      <Chiffres stats={stats} />
    </Carte>
  );
}

export function PanneauBadges({ badges }: { badges: readonly BadgeObtenu[] }) {
  const obtenus = new Map(badges.map((b) => [b.code, b]));
  return (
    <Carte titre={`Mes badges (${obtenus.size}/${CODES_BADGES.length})`} testId="jargo-badges">
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
        {/* Obtenus d'abord, puis les autres, chacun dans l'ordre du catalogue. */}
        {[...CODES_BADGES].sort((x, y) => Number(obtenus.has(y)) - Number(obtenus.has(x))).map((code) => {
          const b = obtenus.get(code);
          const Icone = ICONES[code];
          return (
            <li
              key={code}
              data-obtenu={b ? "oui" : "non"}
              title={BADGES[code].description}
              aria-label={`${BADGES[code].nom} : ${b ? `obtenu ${b.nombre} fois, dernière fois le ${formaterJour(b.dernierJour)}` : "pas encore obtenu"}. ${BADGES[code].description}`}
              className={cn(
                "flex items-center gap-2.5 rounded-kl-control border px-2.5 py-1.5",
                b ? "border-jg-bien bg-kl-bg" : "border-kl-line opacity-55",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-kl-pill",
                  b ? "bg-jg-bien text-jg-on-bien" : "bg-kl-surface-2 text-kl-muted",
                )}
              >
                <Icone className="size-4" />
              </span>
              <span aria-hidden className="flex min-w-0 flex-col">
                <span className="text-[13px] leading-tight font-semibold text-kl-text">
                  {BADGES[code].nom}
                  {b ? <span className="ml-1.5 text-jg-bien">× {b.nombre}</span> : null}
                </span>
                <span className="text-[12px] leading-snug text-kl-muted">{BADGES[code].description}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </Carte>
  );
}

/** Fin de partie : place dans le CSE, répartition du jour, badges gagnés aujourd'hui. */
export function ComparaisonFin({ jour, nouveaux, essais }: { jour: ResumeJour; nouveaux: CodeBadge[]; essais: number | null }) {
  const phrases = jour.moi ? phrasesComparaison(jour.moi) : [];
  return (
    <div className="flex flex-col gap-4 text-left" data-testid="jargo-comparaison">
      {phrases.map((p) => (
        <p key={p} className="text-center text-sm font-semibold text-kl-text lg:text-left">
          {p}
        </p>
      ))}
      {nouveaux.length ? (
        <div className="flex flex-wrap justify-center gap-2 lg:justify-start" aria-label="Badges gagnés aujourd'hui">
          {nouveaux.map((code) => {
            const Icone = ICONES[code];
            return (
              <span
                key={code}
                className="flex items-center gap-1.5 rounded-kl-pill bg-jg-bien px-3 py-1 text-[13px] font-semibold text-jg-on-bien"
              >
                <Icone aria-hidden className="size-4" />
                Badge : {BADGES[code].nom}
              </span>
            );
          })}
        </div>
      ) : null}
      {jour.finies > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-kl-text-2">
            Résultats du CSE aujourd&apos;hui ({pluriel(jour.finies, "partie")} finie{jour.finies > 1 ? "s" : ""})
          </h3>
          <Barres
            repartition={jour.repartition}
            echecs={jour.perdues}
            surligne={essais}
            libelle={`Répartition des résultats du CSE aujourd'hui par nombre d'essais (sur ${ESSAIS_MAX})`}
          />
        </div>
      ) : null}
    </div>
  );
}
