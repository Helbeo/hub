import { CalendarDays, MapPin } from "lucide-react";
import { BoutonInscription } from "@/components/accueil/bouton-inscription";
import type { EvenementAccueil } from "@/lib/evenements";
import { dateEvenement, pastilleDate } from "@/lib/evenements-regles";

/**
 * Section « Événements » de l'accueil (migration 20), sous « Vos applications » : les
 * événements à venir du CSE (image, date, lieu), et l'inscription quand l'admin l'a ouverte.
 * Le HUB garde son cadre neutre (cartes blanches, tokens --hub-*) ; la couleur du CSE
 * (accent) marque la date. Rien n'est affiché s'il n'y a aucun événement à venir.
 */
export function EvenementsCse({ evenements }: { evenements: EvenementAccueil[] }) {
  if (evenements.length === 0) return null;
  return (
    <section aria-labelledby="titre-evenements" className="flex flex-col gap-4" data-testid="evenements">
      <div className="flex items-baseline gap-3">
        <h2 id="titre-evenements" className="font-display text-[22px] leading-[1.2] font-bold text-hub-text">Événements</h2>
        <span className="rounded-kl-pill bg-hub-surface-2 px-2.5 py-0.5 text-xs font-medium text-hub-text-2">{evenements.length}</span>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {evenements.map((e) => (
          <CarteEvenement key={e.id} evenement={e} />
        ))}
      </ul>
    </section>
  );
}

function CarteEvenement({ evenement: e }: { evenement: EvenementAccueil }) {
  const { jour, mois } = pastilleDate(e.starts_at);
  const idTitre = `evenement-${e.id}`;
  return (
    <li aria-labelledby={idTitre} className="flex flex-col overflow-hidden rounded-hub-card border border-hub-line bg-hub-surface shadow-hub" data-testid="evenement">
      <div className="relative aspect-[16/9] w-full bg-hub-mint-soft">
        {e.imageUrl ? (
          // URL signée du bucket privé (valable une heure) : pas d'optimisation d'image de Next.js.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={e.imageUrl} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <span aria-hidden className="flex size-full items-center justify-center text-hub-mint-text">
            <CalendarDays className="size-10" />
          </span>
        )}
        <span aria-hidden className="absolute top-3 left-3 flex min-w-14 flex-col items-center rounded-2xl bg-hub-surface px-2.5 py-1.5 leading-none shadow-hub">
          <span className="font-display text-xl font-extrabold text-kl-accent-text">{jour}</span>
          <span className="text-[11px] font-semibold text-hub-muted uppercase">{mois}</span>
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
        <div className="flex flex-col gap-1.5">
          <h3 id={idTitre} className="font-display text-lg leading-tight font-bold text-hub-text" data-testid="titre-evenement">{e.title}</h3>
          <p className="flex items-start gap-1.5 text-sm text-hub-text-2">
            <CalendarDays aria-hidden className="mt-0.5 size-4 shrink-0 text-hub-muted" />
            <span className="first-letter:uppercase">{dateEvenement(e.starts_at)}</span>
          </p>
          <p className="flex items-start gap-1.5 text-sm text-hub-text-2">
            <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-hub-muted" />
            <span className="break-words">{e.location}</span>
          </p>
        </div>
        {e.description ? (
          <details className="group text-sm text-hub-text-2">
            <summary className="cursor-pointer font-medium text-hub-text underline-offset-4 hover:underline">Détails</summary>
            <p className="mt-2 leading-relaxed break-words whitespace-pre-line">{e.description}</p>
          </details>
        ) : null}
        <div className="mt-auto">
          <BoutonInscription eventId={e.id} inscrit={e.inscrit} ouvert={e.registrations_open} titre={e.title} />
        </div>
      </div>
    </li>
  );
}
