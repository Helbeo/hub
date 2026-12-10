// /annonces/[annonce]/modifier (migration 29) : l'auteur modifie son annonce (texte, prix,
// photos). Garde du module ; annonce d'un autre membre, d'un autre CSE ou inconnue →
// « introuvable » (la base refuse aussi : save_listing).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireAnnonce } from "@/components/annonces/formulaire-annonce";
import { classeTitre } from "@/components/ecran-cse";
import { lireUneAnnonce, urlsPhotos } from "@/lib/annonces";
import { prixPourChamp } from "@/lib/annonces-regles";
import { exigerModule } from "@/lib/modules";
import { Squelette } from "@/components/squelette";

export default function PageModifierAnnonce({ params }: PageProps<"/annonces/[annonce]/modifier">) {
  return (
    <Suspense fallback={<Squelette forme="formulaire" />}>
      <Contenu params={params} />
    </Suspense>
  );
}

async function Contenu({ params }: { params: PageProps<"/annonces/[annonce]/modifier">["params"] }) {
  const session = await exigerModule("annonces");
  const { annonce: id } = await params;
  const lu = await lireUneAnnonce(id);
  if (!lu || !lu.annonce.mienne) notFound();
  const a = lu.annonce;
  const urls = await urlsPhotos(session.membership.org_id, a.photos);

  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <Link href={`/annonces/${a.id}`} className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Retour à l&apos;annonce</Link>
      <h1 className={classeTitre}>Modifier l&apos;annonce</h1>
      <FormulaireAnnonce
        initiales={{
          id: a.id,
          titre: a.titre,
          description: a.description ?? "",
          prix: prixPourChamp(a.prixCentimes),
          categorie: a.categorie,
          lieu: a.lieu ?? "",
          contact: a.contact ?? "",
          lien: a.lienOrigine ?? "",
          photos: a.photos.map((chemin) => ({ chemin, url: urls.get(chemin) ?? "" })),
        }}
      />
    </section>
  );
}
