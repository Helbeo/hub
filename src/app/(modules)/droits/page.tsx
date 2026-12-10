// /droits (migration 34) : « Vos droits » — questions-réponses et documents du CSE
// (mutuelle, congés, temps de travail, salaire, accords d'entreprise…), par thème, avec
// recherche (questions et réponses, sans tenir compte des accents) et filtre par thème
// (?q=, ?theme=, formulaire GET : fonctionne sans JavaScript). Lecture sous RLS, filtrée
// sur le CSE ; tout le contenu est produit après exigerModule("droits").
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, Search } from "lucide-react";
import { Fiche, IconeDroits } from "@/components/droits/fiche";
import { fichesDuCse } from "@/lib/droits";
import { THEMES, filtrerFiches, lireFiltresDroits, parTheme, themesDisponibles } from "@/lib/droits-regles";
import { motsClient } from "@/lib/clients-regles";
import { exigerModule } from "@/lib/modules";
import { Squelette } from "@/components/squelette";

export default function PageDroits({ searchParams }: PageProps<"/droits">) {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu searchParams={searchParams} />
    </Suspense>
  );
}

const classeChampFiltre =
  "h-11 min-w-0 rounded-kl-control border border-hub-line bg-hub-surface px-3 text-base text-hub-text outline-none focus-visible:border-kl-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus";

async function Contenu({ searchParams }: { searchParams: PageProps<"/droits">["searchParams"] }) {
  const session = await exigerModule("droits");
  const mots = motsClient(session.tenant.kind);
  const filtres = lireFiltresDroits(await searchParams);
  const toutes = await fichesDuCse(session);
  const trouvees = filtrerFiches(toutes, filtres);
  const themes = themesDisponibles(toutes);
  const filtre = Boolean(filtres.q || filtres.theme);
  const admin = session.membership.role === "admin";

  return (
    <>
      <Link href="/" className="flex items-center gap-1.5 self-start text-sm text-hub-text-2 underline-offset-4 hover:underline">
        <ArrowLeft aria-hidden className="size-4" />
        Accueil
      </Link>
      <section className="flex flex-col gap-3 rounded-hub-card border border-hub-line bg-hub-surface p-6 shadow-hub sm:p-8">
        <div className="flex items-center gap-4">
          <IconeDroits className="size-14 [&_svg]:size-7" />
          <h1 className="font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] text-hub-text sm:text-[36px]">Vos droits</h1>
        </div>
        <p className="text-base text-hub-text-2">
          Mutuelle, congés, temps de travail, accords d&apos;entreprise : les réponses et les documents {mots.du}. Une question sans réponse ici ?
          Contactez vos élus.
        </p>
        {admin ? (
          <Link href="/admin/droits" className="self-start text-sm font-medium text-hub-mint-text underline-offset-4 hover:underline">
            Gérer les fiches
          </Link>
        ) : null}
      </section>

      {toutes.length === 0 ? (
        <p className="rounded-hub-card border border-dashed border-hub-line-strong bg-hub-surface p-5 text-sm text-hub-text-2">
          Aucune fiche n&apos;est encore publiée. Revenez bientôt !
        </p>
      ) : (
        <>
          <form role="search" method="get" action="/droits" className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end" data-testid="recherche-droits">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <label htmlFor="q-droits" className="text-sm font-medium text-hub-text">Rechercher</label>
              <input id="q-droits" name="q" type="search" defaultValue={filtres.q} maxLength={100} placeholder="Ex. : enfant malade, RTT, mutuelle" className={classeChampFiltre} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="theme-filtre" className="text-sm font-medium text-hub-text">Thème</label>
              <select id="theme-filtre" name="theme" defaultValue={filtres.theme ?? ""} className={classeChampFiltre}>
                <option value="">Tous</option>
                {themes.map((t) => (
                  <option key={t} value={t}>{THEMES[t]}</option>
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

          {filtre ? (
            <p role="status" className="text-sm text-hub-text-2" data-testid="nombre-fiches">
              {trouvees.length === 0
                ? "Aucune fiche ne correspond à votre recherche."
                : `${trouvees.length} fiche${trouvees.length > 1 ? "s" : ""} trouvée${trouvees.length > 1 ? "s" : ""}`}
              {" · "}
              <Link href="/droits" className="font-medium text-hub-text underline underline-offset-4">Tout afficher</Link>
            </p>
          ) : null}

          {parTheme(trouvees).map((g) => (
            <section key={g.theme} aria-labelledby={`theme-${g.theme}`} className="flex flex-col gap-3" data-testid="theme-droits">
              <h2 id={`theme-${g.theme}`} className="font-display text-[22px] leading-[1.2] font-bold text-hub-text">{g.libelle}</h2>
              <ul className="flex flex-col divide-y divide-hub-line rounded-hub-card border border-hub-line bg-hub-surface shadow-hub">
                {g.fiches.map((f) => (
                  <Fiche key={f.id} fiche={f} ouverte={Boolean(filtres.q)} />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </>
  );
}
