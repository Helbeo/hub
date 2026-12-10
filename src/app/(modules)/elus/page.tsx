// /elus (migrations 31 et 32) : « Vos élus » — contact du CSE, élections à venir ou récentes
// (dates, listes de candidats, professions de foi), trombinoscope par mandat (titulaires,
// suppléants, représentants syndicaux ; fonction d'abord) et commissions. Lecture sous RLS,
// filtrée sur le CSE ; tout le contenu est produit après exigerModule("elus").
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BlocContact, CarteCommission, CarteElu, IconeElus } from "@/components/elus/carte-elu";
import { BlocElection } from "@/components/elus/election";
import { commissionsDuCse, contactDuCse, electionsDuCse, elusDuCse } from "@/lib/elus";
import { electionsAffichees } from "@/lib/elections-regles";
import { aujourdhuiParis } from "@/lib/invitations";
import { parMandat } from "@/lib/elus-regles";
import { majuscule, motsClient } from "@/lib/clients-regles";
import { exigerModule } from "@/lib/modules";
import { Squelette } from "@/components/squelette";

export default function PageElus() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  const session = await exigerModule("elus");
  const mots = motsClient(session.tenant.kind);
  const [elus, commissions, contact, elections] = await Promise.all([
    elusDuCse(session),
    commissionsDuCse(session),
    contactDuCse(session),
    electionsDuCse(session),
  ]);
  const aujourdhui = aujourdhuiParis(new Date());
  const scrutins = electionsAffichees(elections, aujourdhui);
  const admin = session.membership.role === "admin";
  const groupes = parMandat(elus);
  const noms = new Map(elus.map((e) => [e.id, e.full_name]));
  // Commissions de chaque élu, pour sa carte.
  const commissionsDe = (id: string) => commissions.filter((c) => c.membres.includes(id)).map((c) => c.name);

  return (
    <>
      <Link href="/" className="flex items-center gap-1.5 self-start text-sm text-hub-text-2 underline-offset-4 hover:underline">
        <ArrowLeft aria-hidden className="size-4" />
        Accueil
      </Link>
      <section className="flex flex-col gap-3 rounded-hub-card border border-hub-line bg-hub-surface p-6 shadow-hub sm:p-8">
        <div className="flex items-center gap-4">
          <IconeElus className="size-14 [&_svg]:size-7" />
          <h1 className="font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] text-hub-text sm:text-[36px]">Vos élus</h1>
        </div>
        <p className="text-base text-hub-text-2">
          Les élus qui vous représentent {mots.dans}, leurs commissions, comment les joindre et les prochaines élections.
        </p>
        {admin ? (
          <Link href="/admin/elus" className="self-start text-sm font-medium text-hub-mint-text underline-offset-4 hover:underline">
            Gérer les élus
          </Link>
        ) : null}
      </section>

      {contact ? <BlocContact contact={contact} titre={`Contacter ${mots.le}`} /> : null}

      {scrutins.map((e) => (
        <BlocElection key={e.id} election={e} aujourdhui={aujourdhui} />
      ))}

      {groupes.length === 0 ? (
        <p className="rounded-hub-card border border-dashed border-hub-line-strong bg-hub-surface p-5 text-sm text-hub-text-2">
          La liste des élus n&apos;est pas encore publiée. Revenez bientôt !
        </p>
      ) : (
        groupes.map((g) => (
          <section key={g.code} aria-labelledby={`titre-${g.code}`} className="flex flex-col gap-4" data-testid="mandat">
            <h2 id={`titre-${g.code}`} className="font-display text-[22px] leading-[1.2] font-bold text-hub-text">
              {g.libelle} <span className="text-base font-medium text-hub-muted">· {g.elus.length}</span>
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              {g.elus.map((e) => (
                <CarteElu key={e.id} elu={e} commissions={commissionsDe(e.id)} />
              ))}
            </ul>
          </section>
        ))
      )}

      {commissions.length > 0 ? (
        <section aria-labelledby="titre-commissions" className="flex flex-col gap-4">
          <h2 id="titre-commissions" className="font-display text-[22px] leading-[1.2] font-bold text-hub-text">
            {majuscule(`commissions ${mots.du}`)}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            {commissions.map((c) => (
              <CarteCommission key={c.id} commission={c} noms={noms} />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
