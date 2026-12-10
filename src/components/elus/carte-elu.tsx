import { Clock, Mail, MapPin, Phone, UsersRound } from "lucide-react";
import type { EluAffiche } from "@/lib/elus";
import { initiales, lienEmail, lienTelephone, libelleMandat, type Commission, type ContactCse } from "@/lib/elus-regles";
import { cn } from "@/lib/utils";

/**
 * Icône de la rubrique « Vos élus » (migration 31) : même gabarit que les applications
 * (icône carrée arrondie en dégradé), à la couleur ardoise de l'espace « Votre CSE »
 * (tokens --mod-cse*).
 */
export function IconeElus({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-2xl bg-linear-135 from-mod-cse to-mod-cse-2 text-mod-cse-on shadow-sm",
        className,
      )}
    >
      <UsersRound className="size-5" />
    </span>
  );
}

/** Photo de l'élu (URL signée du bucket privé), ou ses initiales. */
export function AvatarElu({ nom, photoUrl, className }: { nom: string; photoUrl: string | null; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-mod-cse-soft font-display text-lg font-bold text-mod-cse-text",
        className,
      )}
    >
      {photoUrl ? (
        // URL signée du bucket privé : pas d'optimisation d'image de Next.js.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl} alt="" className="size-full object-cover" />
      ) : (
        initiales(nom)
      )}
    </span>
  );
}

const classeLienContact =
  "flex min-w-0 items-center gap-1.5 rounded-kl-control text-sm font-medium text-hub-mint-text underline-offset-4 outline-none hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus";

/** Carte d'un élu (trombinoscope) : photo, nom, fonction, mandat, collège, liste, poste, contact. */
export function CarteElu({ elu: e, commissions }: { elu: EluAffiche; commissions: string[] }) {
  const mail = lienEmail(e.email);
  const tel = lienTelephone(e.phone);
  const idNom = `elu-${e.id}`;
  return (
    <li aria-labelledby={idNom} className="flex flex-col gap-3 rounded-hub-card border border-hub-line bg-hub-surface p-4 shadow-hub sm:p-5" data-testid="elu">
      <div className="flex items-center gap-4">
        <AvatarElu nom={e.full_name} photoUrl={e.photoUrl} />
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id={idNom} className="font-display text-lg leading-tight font-bold text-hub-text">{e.full_name}</h3>
          {e.office ? (
            <span className="self-start rounded-kl-pill bg-mod-cse-soft px-2.5 py-0.5 text-xs font-semibold text-mod-cse-text" data-testid="fonction-elu">
              {e.office}
            </span>
          ) : null}
          <span className="text-[13px] text-hub-text-2">
            {[libelleMandat(e.mandate), e.college, e.union_name].filter(Boolean).join(" · ")}
          </span>
        </div>
      </div>
      {e.job_title ? <p className="text-sm text-hub-text-2">{e.job_title}</p> : null}
      {commissions.length > 0 ? (
        <p className="text-[13px] text-hub-muted">
          {commissions.length > 1 ? "Commissions" : "Commission"} : {commissions.join(", ")}
        </p>
      ) : null}
      {mail || tel ? (
        <div className="mt-auto flex flex-col gap-1.5 border-t border-hub-line pt-3">
          {mail ? (
            <a href={mail} className={classeLienContact}>
              <Mail aria-hidden className="size-4 shrink-0" />
              <span className="truncate">{e.email}</span>
            </a>
          ) : null}
          {tel ? (
            <a href={tel} className={classeLienContact}>
              <Phone aria-hidden className="size-4 shrink-0" />
              {e.phone}
            </a>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** « Contacter le CSE » : e-mail, téléphone, local, permanences (ce qui est renseigné). */
export function BlocContact({ contact, titre }: { contact: ContactCse; titre: string }) {
  const mail = lienEmail(contact.email);
  const tel = lienTelephone(contact.phone);
  return (
    <section aria-labelledby="titre-contact" className="flex flex-col gap-3 rounded-hub-card border border-hub-line bg-mod-cse-soft p-5 sm:p-6" data-testid="contact-cse">
      <h2 id="titre-contact" className="font-display text-[20px] leading-[1.2] font-bold text-hub-text">{titre}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {mail ? (
          <a href={mail} className={classeLienContact}>
            <Mail aria-hidden className="size-4 shrink-0" />
            <span className="truncate">{contact.email}</span>
          </a>
        ) : null}
        {tel ? (
          <a href={tel} className={classeLienContact}>
            <Phone aria-hidden className="size-4 shrink-0" />
            {contact.phone}
          </a>
        ) : null}
        {contact.location ? (
          <p className="flex items-start gap-1.5 text-sm text-hub-text">
            <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-mod-cse-text" />
            {contact.location}
          </p>
        ) : null}
        {contact.office_hours ? (
          <p className="flex items-start gap-1.5 text-sm whitespace-pre-line text-hub-text">
            <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-mod-cse-text" />
            {contact.office_hours}
          </p>
        ) : null}
      </div>
    </section>
  );
}

/** Carte d'une commission : nom, rôle, président, membres. */
export function CarteCommission({ commission: c, noms }: { commission: Commission; noms: Map<string, string> }) {
  const president = c.president ? noms.get(c.president) : undefined;
  const autres = c.membres.filter((m) => m !== c.president).map((m) => noms.get(m)).filter((n): n is string => Boolean(n));
  const idTitre = `commission-${c.id}`;
  return (
    <li aria-labelledby={idTitre} className="flex flex-col gap-2 rounded-hub-card border border-hub-line bg-hub-surface p-4 shadow-hub sm:p-5" data-testid="commission">
      <h3 id={idTitre} className="font-display text-lg leading-tight font-bold text-hub-text">{c.name}</h3>
      {c.description ? <p className="text-sm whitespace-pre-line text-hub-text-2">{c.description}</p> : null}
      {president ? (
        <p className="text-sm text-hub-text">
          <span className="font-semibold">Présidence :</span> {president}
        </p>
      ) : null}
      {autres.length > 0 ? (
        <p className="text-sm text-hub-text">
          <span className="font-semibold">{president ? "Avec" : "Membres"} :</span> {autres.join(", ")}
        </p>
      ) : null}
    </li>
  );
}
