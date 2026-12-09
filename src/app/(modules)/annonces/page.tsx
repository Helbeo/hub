// /annonces (migration 29) : le mur des petites annonces du CSE (disponibles et réservées,
// les plus récentes d'abord), filtrable par catégorie. Accès à « Ma vitrine » (mes annonces,
// à partager) et à « Publier une annonce ».
// Tout est lu après la garde du module, par annonces.list_listings (la base vérifie le CSE
// et le module).
import { Suspense } from "react";
import Link from "next/link";
import { Plus, Store, Tag } from "lucide-react";
import { CarteAnnonce, GrilleAnnonces } from "@/components/annonces/carte-annonce";
import { classeBouton, classeBoutonSecondaire, classeTitre } from "@/components/ecran-cse";
import { lireMurDuCse, urlsPhotos } from "@/lib/annonces";
import { CATEGORIES, estCategorie, filtrerParCategorie, type Categorie } from "@/lib/annonces-regles";
import { exigerModule } from "@/lib/modules";
import { cn } from "@/lib/utils";
import { Squelette } from "@/components/squelette";

export default function PageAnnonces({ searchParams }: PageProps<"/annonces">) {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu searchParams={searchParams} />
    </Suspense>
  );
}

async function Contenu({ searchParams }: { searchParams: PageProps<"/annonces">["searchParams"] }) {
  const session = await exigerModule("annonces");
  const { categorie: brute } = await searchParams;
  const categorie: Categorie | null = estCategorie(brute) ? brute : null;
  const mur = await lireMurDuCse(null);
  if (!mur) throw new Error("Mur des annonces introuvable.");
  const annonces = filtrerParCategorie(mur.annonces, categorie);
  const photos = await urlsPhotos(session.membership.org_id, annonces.flatMap((a) => a.photos.slice(0, 1)));
  const presentes = new Set(mur.annonces.map((a) => a.categorie));

  return (
    <section className="flex flex-col gap-6" data-testid="module-annonces">
      <div className="flex flex-col gap-4 rounded-hub-card border border-hub-line bg-hub-surface p-5 shadow-hub sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-3">
          <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-linear-135 from-mod-annonces to-mod-annonces-2 text-mod-annonces-on">
            <Tag className="size-6" />
          </span>
          <div>
            <h1 className={classeTitre}>Petites annonces</h1>
            <p className="text-sm text-kl-text-2">Achetez et vendez entre collègues.</p>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link href="/annonces/nouvelle" className={cn(classeBouton, "h-11 text-sm sm:w-auto sm:px-5")}>
            <Plus aria-hidden className="size-4" />
            Publier une annonce
          </Link>
          <Link href={`/annonces/vitrine/${mur.moi}`} className={cn(classeBoutonSecondaire, "h-11 text-sm sm:w-auto sm:px-5")}>
            <Store aria-hidden className="size-4" />
            Ma vitrine
          </Link>
        </div>
      </div>

      {mur.annonces.length > 0 ? (
        <nav aria-label="Catégories" className="flex flex-wrap gap-2">
          <Pastille href="/annonces" active={categorie === null}>Toutes</Pastille>
          {(Object.keys(CATEGORIES) as Categorie[])
            .filter((c) => presentes.has(c))
            .map((c) => (
              <Pastille key={c} href={`/annonces?categorie=${c}`} active={categorie === c}>
                {CATEGORIES[c]}
              </Pastille>
            ))}
        </nav>
      ) : null}

      {annonces.length === 0 ? (
        <p className="rounded-hub-card border border-hub-line bg-hub-surface p-5 text-sm text-kl-text-2 shadow-hub" data-testid="aucune-annonce">
          {categorie ? "Aucune annonce dans cette catégorie pour le moment." : "Aucune annonce pour le moment. Publiez la première !"}
        </p>
      ) : (
        <GrilleAnnonces testId="mur-annonces">
          {annonces.map((a) => (
            <CarteAnnonce key={a.id} annonce={a} photo={photos.get(a.photos[0] ?? "") ?? null} />
          ))}
        </GrilleAnnonces>
      )}
    </section>
  );
}

function Pastille({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "rounded-kl-pill border px-3.5 py-1.5 text-sm font-medium transition-colors",
        active ? "border-mod-annonces-2 bg-mod-annonces-soft text-mod-annonces-text" : "border-hub-line bg-hub-surface text-kl-text-2 hover:bg-kl-surface-2",
      )}
    >
      {children}
    </Link>
  );
}
