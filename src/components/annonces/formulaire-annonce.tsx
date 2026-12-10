"use client";

// Formulaire d'une petite annonce (migration 29) : publier ou modifier. À la création, le
// membre peut d'abord coller le lien d'une de ses annonces (Leboncoin, Vinted…) : titre,
// description, prix et photos sont récupérés pour pré-remplir la fiche, qu'il vérifie avant
// de publier. Si le site bloque la lecture, la fiche garde le lien et se remplit à la main.
// Photos : réduites dans le navigateur (1600 px, JPEG ; les métadonnées comme la position
// GPS disparaissent), puis déposées une à une dans le dossier du membre.
import { startTransition, useActionState, useRef, useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, ImagePlus, Link2, X } from "lucide-react";
import {
  deposerUnePhoto,
  enregistrerAnnonce,
  importerDepuisLien,
  type PhotoDeposee,
  type ResultatAnnonce,
} from "@/app/(modules)/annonces/actions";
import { classePetitBouton } from "@/components/admin/commun";
import { classeBouton, classeChamp, classeLibelle } from "@/components/ecran-cse";
import {
  CATEGORIES,
  CONTACT_MAX,
  DESCRIPTION_MAX,
  LIEN_MAX,
  LIEU_MAX,
  PHOTOS_MAX,
  PHOTO_COTE_MAX,
  TITRE_MAX,
  type Categorie,
} from "@/lib/annonces-regles";
import { cn } from "@/lib/utils";

export type ValeursAnnonce = {
  id: string | null;
  titre: string;
  description: string;
  prix: string;
  categorie: Categorie;
  lieu: string;
  contact: string;
  lien: string;
  photos: PhotoDeposee[];
};

export const VALEURS_VIDES: ValeursAnnonce = {
  id: null,
  titre: "",
  description: "",
  prix: "",
  categorie: "autre",
  lieu: "",
  contact: "",
  lien: "",
  photos: [],
};

const classeZone =
  "min-h-28 w-full min-w-0 resize-y rounded-kl-control border border-kl-line bg-kl-surface px-3 py-2.5 text-base leading-relaxed text-kl-text outline-none placeholder:text-kl-muted focus-visible:border-kl-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus";
const classeCarte = "flex flex-col gap-4 rounded-hub-card border border-hub-line bg-hub-surface p-5 shadow-hub sm:p-6";

/** Réduit une photo dans le navigateur (plus grand côté 1600 px, JPEG). */
async function reduirePhoto(fichier: File): Promise<Blob | null> {
  try {
    const image = await createImageBitmap(fichier);
    const echelle = Math.min(1, PHOTO_COTE_MAX / Math.max(image.width, image.height));
    const toile = document.createElement("canvas");
    toile.width = Math.max(1, Math.round(image.width * echelle));
    toile.height = Math.max(1, Math.round(image.height * echelle));
    const contexte = toile.getContext("2d");
    if (!contexte) return null;
    // Fond blanc sous les PNG transparents (le JPEG n'a pas de transparence).
    contexte.fillStyle = "white";
    contexte.fillRect(0, 0, toile.width, toile.height);
    contexte.drawImage(image, 0, 0, toile.width, toile.height);
    image.close();
    return await new Promise((resoudre) => toile.toBlob((b) => resoudre(b), "image/jpeg", 0.85));
  } catch {
    return null;
  }
}

export function FormulaireAnnonce({ initiales }: { initiales: ValeursAnnonce }) {
  const creation = initiales.id === null;
  const [valeurs, setValeurs] = useState(initiales);
  // Change à chaque import : les champs repartent des valeurs récupérées.
  const [version, setVersion] = useState(0);
  const [photos, setPhotos] = useState<PhotoDeposee[]>(initiales.photos);
  const [resultat, action, enCours] = useActionState<ResultatAnnonce, FormData>(enregistrerAnnonce, null);

  function importe(v: Omit<ValeursAnnonce, "id" | "categorie" | "lieu" | "contact">) {
    setValeurs((actuelles) => ({ ...actuelles, ...v }));
    setPhotos(v.photos.length ? v.photos : photos);
    setVersion((n) => n + 1);
  }

  return (
    <div className="flex flex-col gap-5">
      {creation ? <ImportDepuisLien onImporte={importe} /> : null}

      <form
        key={version}
        onSubmit={(e) => {
          e.preventDefault();
          const donnees = new FormData(e.currentTarget);
          startTransition(() => action(donnees));
        }}
        className={classeCarte}
        data-testid="formulaire-annonce"
      >
        {valeurs.id ? <input type="hidden" name="id" value={valeurs.id} /> : null}
        {photos.map((p) => (
          <input key={p.chemin} type="hidden" name="photo" value={p.chemin} />
        ))}

        <Photos photos={photos} setPhotos={setPhotos} />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="titre-annonce" className={classeLibelle}>Titre</label>
          <input
            id="titre-annonce"
            name="titre"
            required
            minLength={3}
            maxLength={TITRE_MAX}
            defaultValue={valeurs.titre}
            placeholder="Ex. : Poussette trio, très bon état"
            className={classeChamp}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="prix-annonce" className={classeLibelle}>
              Prix en euros <span className="font-normal text-kl-muted">(facultatif)</span>
            </label>
            <input
              id="prix-annonce"
              name="prix"
              inputMode="decimal"
              maxLength={12}
              defaultValue={valeurs.prix}
              placeholder="Ex. : 25"
              className={classeChamp}
              aria-describedby="aide-prix"
            />
            <p id="aide-prix" className="text-xs text-kl-muted">0 pour un don. Vide : prix à discuter.</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="categorie-annonce" className={classeLibelle}>Catégorie</label>
            <select id="categorie-annonce" name="categorie" defaultValue={valeurs.categorie} className={classeChamp}>
              {(Object.keys(CATEGORIES) as Categorie[]).map((c) => (
                <option key={c} value={c}>{CATEGORIES[c]}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="description-annonce" className={classeLibelle}>
            Description <span className="font-normal text-kl-muted">(facultative)</span>
          </label>
          <textarea
            id="description-annonce"
            name="description"
            rows={5}
            maxLength={DESCRIPTION_MAX}
            defaultValue={valeurs.description}
            placeholder="État, dimensions, ce qui est inclus…"
            className={classeZone}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="lieu-annonce" className={classeLibelle}>
              Lieu de remise <span className="font-normal text-kl-muted">(facultatif)</span>
            </label>
            <input id="lieu-annonce" name="lieu" maxLength={LIEU_MAX} defaultValue={valeurs.lieu} placeholder="Ex. : site de Lyon, à l'accueil" className={classeChamp} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="contact-annonce" className={classeLibelle}>
              Pour me joindre <span className="font-normal text-kl-muted">(facultatif)</span>
            </label>
            <input id="contact-annonce" name="contact" maxLength={CONTACT_MAX} defaultValue={valeurs.contact} placeholder="Ex. : Teams, poste 1234" className={classeChamp} />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="lien-annonce" className={classeLibelle}>
            Lien de l&apos;annonce d&apos;origine <span className="font-normal text-kl-muted">(facultatif)</span>
          </label>
          <input id="lien-annonce" name="lien" type="url" maxLength={LIEN_MAX} defaultValue={valeurs.lien} placeholder="https://…" className={classeChamp} />
        </div>

        <p className="text-xs text-kl-muted">
          Votre annonce est visible des seuls membres de votre CSE, avec votre nom. La vente se fait entre collègues, sans le CSE.
        </p>

        {resultat && !resultat.ok ? (
          <p role="alert" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-danger">{resultat.erreur}</p>
        ) : null}

        <button type="submit" disabled={enCours} className={cn(classeBouton, "sm:w-auto sm:self-start sm:px-8")}>
          {enCours ? "Enregistrement…" : creation ? "Publier l'annonce" : "Enregistrer les modifications"}
        </button>
      </form>
    </div>
  );
}

function ImportDepuisLien({ onImporte }: { onImporte: (v: Omit<ValeursAnnonce, "id" | "categorie" | "lieu" | "contact">) => void }) {
  const [lien, setLien] = useState("");
  const [message, setMessage] = useState<{ texte: string; complet: boolean } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function recuperer() {
    setErreur(null);
    setMessage(null);
    demarrer(async () => {
      const r = await importerDepuisLien(lien);
      if (!r.ok) {
        setErreur(r.erreur);
        return;
      }
      onImporte(r.valeurs);
      setMessage({ texte: r.message, complet: r.complet });
    });
  }

  return (
    <section className={classeCarte} aria-labelledby="titre-import" data-testid="import-annonce">
      <div className="flex flex-col gap-1">
        <h2 id="titre-import" className="flex items-center gap-2 font-display text-lg font-bold">
          <Link2 aria-hidden className="size-5 text-mod-annonces-text" />
          Déjà en ligne sur Leboncoin, Vinted… ?
        </h2>
        <p className="text-sm text-kl-text-2">Collez le lien de votre annonce : on récupère le titre, le prix, la description et les photos.</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="lien-import" className="sr-only">Lien de votre annonce</label>
        <input
          id="lien-import"
          type="url"
          inputMode="url"
          value={lien}
          onChange={(e) => setLien(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (lien.trim()) recuperer();
            }
          }}
          placeholder="https://www.leboncoin.fr/…"
          className={cn(classeChamp, "flex-1")}
        />
        <button type="button" onClick={recuperer} disabled={enCours || !lien.trim()} className={cn(classePetitBouton, "h-11 px-4")}>
          {enCours ? "Récupération…" : "Récupérer l'annonce"}
        </button>
      </div>
      {erreur ? <p role="alert" className="text-sm text-kl-danger">{erreur}</p> : null}
      {message ? (
        <p
          role="status"
          className={cn("rounded-kl-control px-3 py-2.5 text-sm", message.complet ? "bg-mod-annonces-soft text-kl-text" : "bg-kl-surface-2 text-kl-text")}
          data-testid="message-import"
        >
          {message.texte}
        </p>
      ) : null}
      <p className="text-xs text-kl-muted">Pas d&apos;annonce en ligne ? Remplissez simplement la fiche ci-dessous.</p>
    </section>
  );
}

function Photos({ photos, setPhotos }: { photos: PhotoDeposee[]; setPhotos: React.Dispatch<React.SetStateAction<PhotoDeposee[]>> }) {
  const entree = useRef<HTMLInputElement>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const place = PHOTOS_MAX - photos.length;

  function ajouter(fichiers: File[]) {
    setErreur(null);
    demarrer(async () => {
      for (const fichier of fichiers.slice(0, place)) {
        const reduite = await reduirePhoto(fichier);
        if (!reduite) {
          setErreur("Une photo n'a pas pu être lue (format non pris en charge).");
          continue;
        }
        const donnees = new FormData();
        donnees.set("photo", new File([reduite], "photo.jpg", { type: "image/jpeg" }));
        const r = await deposerUnePhoto(donnees);
        if (!r.ok) setErreur(r.erreur);
        else setPhotos((p) => (p.length < PHOTOS_MAX ? [...p, r.photo] : p));
      }
      if (fichiers.length > place) setErreur(`${PHOTOS_MAX} photos au plus : les suivantes n'ont pas été ajoutées.`);
    });
  }

  function deplacer(i: number, sens: -1 | 1) {
    setPhotos((p) => {
      const j = i + sens;
      if (j < 0 || j >= p.length) return p;
      const copie = [...p];
      [copie[i], copie[j]] = [copie[j], copie[i]];
      return copie;
    });
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className={cn(classeLibelle, "mb-1.5")}>
        Photos <span className="font-normal text-kl-muted">({photos.length}/{PHOTOS_MAX}, la première sert de couverture)</span>
      </legend>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" data-testid="photos-annonce">
        {photos.map((p, i) => (
          <li key={p.chemin} className="relative aspect-square overflow-hidden rounded-kl-control border border-kl-line bg-kl-surface-2">
            {p.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.url} alt={`Photo ${i + 1}`} className="size-full object-cover" />
            ) : null}
            <span className="absolute inset-x-1 bottom-1 flex justify-between gap-1">
              <span className="flex gap-1">
                {i > 0 ? (
                  <button type="button" onClick={() => deplacer(i, -1)} className="rounded-full bg-hub-surface/90 p-1 shadow" aria-label={`Avancer la photo ${i + 1}`}>
                    <ArrowLeft aria-hidden className="size-3.5" />
                  </button>
                ) : null}
                {i < photos.length - 1 ? (
                  <button type="button" onClick={() => deplacer(i, 1)} className="rounded-full bg-hub-surface/90 p-1 shadow" aria-label={`Reculer la photo ${i + 1}`}>
                    <ArrowRight aria-hidden className="size-3.5" />
                  </button>
                ) : null}
              </span>
              <button
                type="button"
                onClick={() => setPhotos((l) => l.filter((x) => x.chemin !== p.chemin))}
                className="rounded-full bg-hub-surface/90 p-1 shadow"
                aria-label={`Retirer la photo ${i + 1}`}
              >
                <X aria-hidden className="size-3.5" />
              </button>
            </span>
          </li>
        ))}
        {place > 0 ? (
          <li>
            <button
              type="button"
              onClick={() => entree.current?.click()}
              disabled={enCours}
              className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-kl-control border border-dashed border-kl-line text-xs text-kl-text-2 hover:bg-kl-surface-2"
            >
              <ImagePlus aria-hidden className="size-6" />
              {enCours ? "Envoi…" : "Ajouter des photos"}
            </button>
          </li>
        ) : null}
      </ul>
      <input
        ref={entree}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/*"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label="Choisir des photos"
        data-testid="choisir-photos"
        onChange={(e) => {
          const fichiers = Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value = "";
          if (fichiers.length) ajouter(fichiers);
        }}
      />
      {erreur ? <p role="alert" className="text-sm text-kl-danger">{erreur}</p> : null}
    </fieldset>
  );
}
