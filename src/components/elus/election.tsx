import { ArrowUpRight, CalendarDays, FileText } from "lucide-react";
import type { ElectionAffichee, ListeAffichee } from "@/lib/elus";
import { dateLongue, etatElection, lienSur } from "@/lib/elections-regles";

const ETATS = {
  a_venir: "À venir",
  en_cours: "En cours",
  terminee: "Terminée",
} as const;

/**
 * Bloc d'une élection (migration 32) sur « Vos élus » : état, dates des tours, modalités,
 * lien de vote (https, nouvel onglet, sans opener ni referrer), listes de candidats et
 * professions de foi (URL signées du bucket privé, valables une heure).
 */
export function BlocElection({ election: e, aujourdhui }: { election: ElectionAffichee; aujourdhui: string }) {
  const lien = lienSur(e.url);
  const idTitre = `election-${e.id}`;
  return (
    <section aria-labelledby={idTitre} className="flex flex-col gap-4 rounded-hub-card border border-hub-line bg-hub-surface p-5 shadow-hub sm:p-6" data-testid="election">
      <div className="flex flex-wrap items-center gap-3">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-mod-cse-soft text-mod-cse-text">
          <CalendarDays className="size-5" />
        </span>
        <h2 id={idTitre} className="font-display text-[22px] leading-[1.2] font-bold text-hub-text">{e.title}</h2>
        <span className="rounded-kl-pill bg-mod-cse-soft px-2.5 py-0.5 text-xs font-semibold text-mod-cse-text" data-testid="etat-election">
          {ETATS[etatElection(e, aujourdhui)]}
        </span>
      </div>
      <ul className="flex flex-col gap-1 text-base text-hub-text" data-testid="tours-election">
        <li>
          <span className="font-semibold">{e.second_round ? "1er tour" : "Scrutin"} :</span> {dateLongue(e.first_round)}
        </li>
        {e.second_round ? (
          <li>
            <span className="font-semibold">2nd tour :</span> {dateLongue(e.second_round)}
          </li>
        ) : null}
      </ul>
      {e.description ? <p className="text-sm whitespace-pre-line text-hub-text-2">{e.description}</p> : null}
      {lien ? (
        <a
          href={lien}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 self-start rounded-kl-control text-sm font-medium text-hub-mint-text underline-offset-4 outline-none hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus"
          data-testid="lien-election"
        >
          Plus d&apos;informations
          <ArrowUpRight aria-hidden className="size-4" />
        </a>
      ) : null}
      {e.listes.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold text-hub-text-2">Listes de candidats</h3>
          <ul className="grid gap-3 sm:grid-cols-2">
            {e.listes.map((l) => (
              <CarteListe key={l.id} liste={l} />
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-hub-muted">Les listes de candidats seront publiées ici.</p>
      )}
    </section>
  );
}

function Candidats({ titre, noms }: { titre: string; noms: string[] }) {
  if (noms.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold tracking-wide text-hub-muted uppercase">{titre}</span>
      <ol className="list-inside list-decimal text-sm text-hub-text">
        {noms.map((n, i) => (
          <li key={i}>{n}</li>
        ))}
      </ol>
    </div>
  );
}

function CarteListe({ liste: l }: { liste: ListeAffichee }) {
  const nom = (c: ListeAffichee["candidats"][number]) => (c.job_title ? `${c.full_name} (${c.job_title})` : c.full_name);
  return (
    <li className="flex flex-col gap-3 rounded-hub-card border border-hub-line bg-hub-bg p-4" data-testid="liste-candidats">
      <div className="flex flex-col gap-0.5">
        <span className="font-display text-lg leading-tight font-bold text-hub-text">{l.name}</span>
        {l.college ? <span className="text-[13px] text-hub-text-2">Collège {l.college}</span> : null}
      </div>
      <Candidats titre="Titulaires" noms={l.candidats.filter((c) => c.mandate === "titulaire").map(nom)} />
      <Candidats titre="Suppléants" noms={l.candidats.filter((c) => c.mandate === "suppleant").map(nom)} />
      {l.professionDeFoiUrl ? (
        <a
          href={l.professionDeFoiUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 self-start rounded-kl-control text-sm font-medium text-hub-mint-text underline-offset-4 outline-none hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus"
          data-testid="profession-de-foi"
        >
          <FileText aria-hidden className="size-4" />
          Profession de foi (PDF)
        </a>
      ) : null}
    </li>
  );
}
