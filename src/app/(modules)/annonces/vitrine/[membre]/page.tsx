// /annonces/vitrine/[membre] (migration 29) : la vitrine d'un membre du CSE, toutes ses
// annonces en vente, à partager d'un lien. Sur SA vitrine (« Ma vitrine »), le membre voit
// aussi ses annonces vendues et le bouton « Publier une annonce ».
// Garde du module ; lecture par annonces.list_listings(p_seller) (membre d'un autre CSE ou
// inconnu → « introuvable »).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus, Store } from "lucide-react";
import { CarteAnnonce, GrilleAnnonces } from "@/components/annonces/carte-annonce";
import { BoutonPartager } from "@/components/annonces/partager";
import { classeBouton, classeSection, classeTitre } from "@/components/ecran-cse";
import { lireMurDuCse, urlsPhotos } from "@/lib/annonces";
import { titreVitrine, trierVitrine } from "@/lib/annonces-regles";
import { exigerModule } from "@/lib/modules";
import { cn } from "@/lib/utils";
import { Squelette } from "@/components/squelette";

export default function PageVitrine({ params }: PageProps<"/annonces/vitrine/[membre]">) {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu params={params} />
    </Suspense>
  );
}

async function Contenu({ params }: { params: PageProps<"/annonces/vitrine/[membre]">["params"] }) {
  const session = await exigerModule("annonces");
  const { membre } = await params;
  const mur = await lireMurDuCse(membre);
  if (!mur?.vendeur) notFound();
  const moi = mur.vendeur.id === mur.moi;
  const { enVente, vendues } = trierVitrine(mur.annonces);
  const visibles = moi ? [...enVente, ...vendues] : enVente;
  const photos = await urlsPhotos(session.membership.org_id, visibles.flatMap((a) => a.photos.slice(0, 1)));
  const titre = titreVitrine(mur.vendeur.nom, moi);

  return (
    <section className="flex flex-col gap-6" data-testid="vitrine">
      <Link href="/annonces" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Toutes les annonces</Link>
      <div className="flex flex-col gap-4 rounded-hub-card border border-hub-line bg-hub-surface p-5 shadow-hub sm:flex-row sm:items-start sm:justify-between sm:p-6">
        <div className="flex items-center gap-3">
          <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-linear-135 from-mod-annonces to-mod-annonces-2 text-mod-annonces-on">
            <Store className="size-6" />
          </span>
          <div>
            <h1 className={classeTitre}>{titre}</h1>
            <p className="text-sm text-kl-text-2" data-testid="nombre-annonces">
              {enVente.length === 0 ? "Aucune annonce en vente" : `${enVente.length} annonce${enVente.length > 1 ? "s" : ""} en vente`}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:items-end">
          {moi ? (
            <Link href="/annonces/nouvelle" className={cn(classeBouton, "h-11 text-sm sm:w-auto sm:px-5")}>
              <Plus aria-hidden className="size-4" />
              Publier une annonce
            </Link>
          ) : null}
          <BoutonPartager chemin={`/annonces/vitrine/${mur.vendeur.id}`} titre={titre} libelle={moi ? "Partager ma vitrine" : "Partager cette vitrine"} />
        </div>
      </div>

      {enVente.length === 0 ? (
        <p className="rounded-hub-card border border-hub-line bg-hub-surface p-5 text-sm text-kl-text-2 shadow-hub" data-testid="vitrine-vide">
          {moi ? "Votre vitrine est vide. Publiez une annonce : elle apparaîtra ici et sur le mur des annonces." : "Rien en vente pour le moment."}
        </p>
      ) : (
        <GrilleAnnonces testId="annonces-en-vente">
          {enVente.map((a) => (
            <CarteAnnonce key={a.id} annonce={a} photo={photos.get(a.photos[0] ?? "") ?? null} vendeur={false} />
          ))}
        </GrilleAnnonces>
      )}

      {moi && vendues.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h2 className={classeSection}>Déjà vendues</h2>
          <GrilleAnnonces testId="annonces-vendues">
            {vendues.map((a) => (
              <CarteAnnonce key={a.id} annonce={a} photo={photos.get(a.photos[0] ?? "") ?? null} vendeur={false} />
            ))}
          </GrilleAnnonces>
        </div>
      ) : null}
    </section>
  );
}
