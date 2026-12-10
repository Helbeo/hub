// /annonces/[annonce] (migration 29) : une petite annonce du CSE : photos, prix, état,
// description, lieu de remise, contact, vendeur (lien vers sa vitrine), lien de l'annonce
// d'origine. « Partager » donne le lien à envoyer aux collègues. L'auteur la modifie, change
// son état et la supprime ; un admin du CSE peut la retirer (modération).
// Garde du module ; lecture par annonces.get_listing (annonce d'un autre CSE ou identifiant
// inconnu → « introuvable »).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, MapPin, MessageCircle, Store } from "lucide-react";
import { PastilleEtat } from "@/components/annonces/carte-annonce";
import { GestionAnnonce } from "@/components/annonces/gestion-annonce";
import { BoutonPartager } from "@/components/annonces/partager";
import { classeTitre } from "@/components/ecran-cse";
import { lireUneAnnonce, urlsPhotos } from "@/lib/annonces";
import { NOMS_SITES, siteDe } from "@/lib/annonces-import-regles";
import { CATEGORIES, formatPrix } from "@/lib/annonces-regles";
import { dateLongue } from "@/lib/invitations";
import { exigerModule } from "@/lib/modules";
import { Squelette } from "@/components/squelette";

export default function PageAnnonce({ params }: PageProps<"/annonces/[annonce]">) {
  return (
    <Suspense fallback={<Squelette forme="formulaire" />}>
      <Contenu params={params} />
    </Suspense>
  );
}

function nomSite(lien: string): string {
  try {
    const site = siteDe(new URL(lien).hostname);
    return site === "autre" ? "le site d'origine" : NOMS_SITES[site];
  } catch {
    return "le site d'origine";
  }
}

async function Contenu({ params }: { params: PageProps<"/annonces/[annonce]">["params"] }) {
  const session = await exigerModule("annonces");
  const { annonce: id } = await params;
  const lu = await lireUneAnnonce(id);
  if (!lu) notFound();
  const { annonce: a, estAdmin } = lu;
  const urls = await urlsPhotos(session.membership.org_id, a.photos);
  const photos = a.photos.map((p) => urls.get(p)).filter((u): u is string => !!u);

  return (
    <article className="flex flex-col gap-5" data-testid="page-annonce">
      <Link href="/annonces" className="text-sm text-kl-text-2 underline-offset-4 hover:underline">← Toutes les annonces</Link>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-3">
          {photos.length ? (
            <ul className="flex snap-x snap-mandatory gap-3 overflow-x-auto rounded-hub-card" aria-label="Photos" data-testid="galerie-annonce">
              {photos.map((u, i) => (
                <li key={u} className="relative aspect-[4/3] w-full shrink-0 snap-center overflow-hidden rounded-hub-card border border-hub-line bg-kl-surface-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={u} alt={`${a.titre} : photo ${i + 1} sur ${photos.length}`} className="size-full object-contain" />
                </li>
              ))}
            </ul>
          ) : null}
          {photos.length > 1 ? <p className="text-xs text-kl-muted">{photos.length} photos : faites défiler.</p> : null}
        </div>

        <div className="flex flex-col gap-4 rounded-hub-card border border-hub-line bg-hub-surface p-5 shadow-hub sm:p-6">
          <div className="flex flex-col gap-2">
            <PastilleEtat etat={a.etat} className="self-start" />
            <h1 className={classeTitre}>{a.titre}</h1>
            <p className="font-display text-2xl font-bold text-mod-annonces-text" data-testid="prix-annonce">{formatPrix(a.prixCentimes)}</p>
            <p className="text-sm text-kl-muted">
              {CATEGORIES[a.categorie]} · publiée le {dateLongue(a.creeLe)}
            </p>
          </div>

          {a.description ? <p className="whitespace-pre-line text-kl-text" data-testid="description-annonce">{a.description}</p> : null}

          <ul className="flex flex-col gap-2 text-sm text-kl-text-2">
            <li className="flex items-center gap-2">
              <Store aria-hidden className="size-4 shrink-0" />
              <span>
                Vendu par{" "}
                <Link href={`/annonces/vitrine/${a.vendeurId}`} className="font-medium text-kl-text underline underline-offset-4" data-testid="vendeur-annonce">
                  {a.mienne ? "vous" : (a.vendeur ?? "un collègue")}
                </Link>
              </span>
            </li>
            {a.lieu ? (
              <li className="flex items-center gap-2">
                <MapPin aria-hidden className="size-4 shrink-0" />
                {a.lieu}
              </li>
            ) : null}
            {a.contact ? (
              <li className="flex items-center gap-2">
                <MessageCircle aria-hidden className="size-4 shrink-0" />
                {a.contact}
              </li>
            ) : null}
            {a.lienOrigine ? (
              <li className="flex items-center gap-2">
                <ExternalLink aria-hidden className="size-4 shrink-0" />
                <a href={a.lienOrigine} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-4">
                  Voir l&apos;annonce sur {nomSite(a.lienOrigine)}
                </a>
              </li>
            ) : null}
          </ul>

          <BoutonPartager chemin={`/annonces/${a.id}`} titre={a.titre} libelle="Partager l'annonce" />

          {a.mienne || estAdmin ? <GestionAnnonce id={a.id} titre={a.titre} etat={a.etat} mienne={a.mienne} /> : null}
        </div>
      </div>
    </article>
  );
}
