// /reunions (migration 33) : « Comptes rendus » — bibliothèque des PV et comptes rendus des
// réunions du CSE, du plus récent au plus ancien, par année, avec recherche (titre et
// résumé, sans tenir compte des accents) et filtres par type et par année (?q=, ?type=,
// ?annee=, formulaire GET : fonctionne sans JavaScript). Lecture sous RLS, filtrée sur le
// CSE ; tout le contenu est produit après exigerModule("reunions").
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, Search } from "lucide-react";
import { CarteCompteRendu, IconeComptesRendus } from "@/components/reunions/compte-rendu";
import { comptesRendusDuCse } from "@/lib/reunions";
import { TYPES_REUNION, anneesDisponibles, filtrerComptesRendus, lireFiltres, parAnnee } from "@/lib/reunions-regles";
import { motsClient } from "@/lib/clients-regles";
import { exigerModule } from "@/lib/modules";
import { Squelette } from "@/components/squelette";

export default function PageReunions({ searchParams }: PageProps<"/reunions">) {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu searchParams={searchParams} />
    </Suspense>
  );
}

const classeChampFiltre =
  "h-11 min-w-0 rounded-kl-control border border-hub-line bg-hub-surface px-3 text-base text-hub-text outline-none focus-visible:border-kl-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus";

async function Contenu({ searchParams }: { searchParams: PageProps<"/reunions">["searchParams"] }) {
  const session = await exigerModule("reunions");
  const mots = motsClient(session.tenant.kind);
  const filtres = lireFiltres(await searchParams);
  const tous = await comptesRendusDuCse(session);
  const trouves = filtrerComptesRendus(tous, filtres);
  const annees = anneesDisponibles(tous);
  const filtre = Boolean(filtres.q || filtres.type || filtres.annee);
  const admin = session.membership.role === "admin";

  return (
    <>
      <Link href="/" className="flex items-center gap-1.5 self-start text-sm text-hub-text-2 underline-offset-4 hover:underline">
        <ArrowLeft aria-hidden className="size-4" />
        Accueil
      </Link>
      <section className="flex flex-col gap-3 rounded-hub-card border border-hub-line bg-hub-surface p-6 shadow-hub sm:p-8">
        <div className="flex items-center gap-4">
          <IconeComptesRendus className="size-14 [&_svg]:size-7" />
          <h1 className="font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] text-hub-text sm:text-[36px]">Comptes rendus</h1>
        </div>
        <p className="text-base text-hub-text-2">Les procès-verbaux et comptes rendus des réunions {mots.du}, à consulter quand vous voulez.</p>
        {admin ? (
          <Link href="/admin/reunions" className="self-start text-sm font-medium text-hub-mint-text underline-offset-4 hover:underline">
            Gérer les comptes rendus
          </Link>
        ) : null}
      </section>

      {tous.length === 0 ? (
        <p className="rounded-hub-card border border-dashed border-hub-line-strong bg-hub-surface p-5 text-sm text-hub-text-2">
          Aucun compte rendu n&apos;est encore publié. Revenez bientôt !
        </p>
      ) : (
        <>
          <form role="search" method="get" action="/reunions" className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end" data-testid="recherche-comptes-rendus">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <label htmlFor="q-cr" className="text-sm font-medium text-hub-text">Rechercher</label>
              <input id="q-cr" name="q" type="search" defaultValue={filtres.q} maxLength={100} placeholder="Ex. : mutuelle, budget, télétravail" className={classeChampFiltre} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="type-filtre" className="text-sm font-medium text-hub-text">Type</label>
              <select id="type-filtre" name="type" defaultValue={filtres.type ?? ""} className={classeChampFiltre}>
                <option value="">Tous</option>
                {Object.entries(TYPES_REUNION).map(([code, libelle]) => (
                  <option key={code} value={code}>{libelle}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="annee-filtre" className="text-sm font-medium text-hub-text">Année</label>
              <select id="annee-filtre" name="annee" defaultValue={filtres.annee ?? ""} className={classeChampFiltre}>
                <option value="">Toutes</option>
                {annees.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="flex h-11 items-center justify-center gap-2 rounded-kl-pill bg-mod-cse-2 px-5 text-base font-semibold text-mod-cse-on outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus"
            >
              <Search aria-hidden className="size-4" />
              Chercher
            </button>
          </form>

          <p role="status" className="text-sm text-hub-text-2" data-testid="nombre-comptes-rendus">
            {trouves.length === 0
              ? "Aucun compte rendu ne correspond à votre recherche."
              : `${trouves.length} compte${trouves.length > 1 ? "s" : ""} rendu${trouves.length > 1 ? "s" : ""}${filtre ? " trouvé" + (trouves.length > 1 ? "s" : "") : ""}`}
            {filtre ? (
              <>
                {" · "}
                <Link href="/reunions" className="font-medium text-hub-text underline underline-offset-4">Tout afficher</Link>
              </>
            ) : null}
          </p>

          {parAnnee(trouves).map((g) => (
            <section key={g.annee} aria-labelledby={`annee-${g.annee}`} className="flex flex-col gap-3">
              <h2 id={`annee-${g.annee}`} className="font-display text-[22px] leading-[1.2] font-bold text-hub-text">{g.annee}</h2>
              <div className="flex flex-col gap-3">
                {g.comptesRendus.map((c) => (
                  <CarteCompteRendu key={c.id} compteRendu={c} />
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </>
  );
}
