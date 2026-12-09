"use client";

// Événements du CSE (migration 20) : formulaire de l'admin (créer, modifier), avec image
// mise en avant réduite dans le navigateur avant l'envoi (1600 px, JPEG), et suppression
// avec confirmation.
import { startTransition, useActionState, useEffect, useRef, useState, useTransition } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { ImagePlus } from "lucide-react";
import { enregistrerEvenement, supprimerEvenement, type ResultatEvenement } from "@/app/admin/evenements/actions";
import { classeBoutonDanger, classeFenetre, classeFond, classePetitBoutonDanger } from "@/components/admin/commun";
import { classeBouton, classeBoutonSecondaire, classeChamp, classeLibelle, classeSection } from "@/components/ecran-cse";
import { DESCRIPTION_MAX, IMAGE_COTE_MAX, IMAGE_MAX_OCTETS, LIEU_MAX, TITRE_MAX } from "@/lib/evenements-regles";
import { cn } from "@/lib/utils";

export type ValeursEvenement = {
  id: string;
  titre: string;
  date: string;
  heure: string;
  lieu: string;
  description: string;
  inscriptions: boolean;
  imageUrl: string | null;
  aUneImage: boolean;
};

const classeZone =
  "min-h-28 w-full min-w-0 resize-y rounded-kl-control border border-kl-line bg-kl-surface px-3 py-2.5 text-base leading-relaxed text-kl-text outline-none placeholder:text-kl-muted focus-visible:border-kl-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus";

/**
 * Réduit une photo (1600 px au plus par défaut, JPEG) : les photos de téléphone dépassent
 * souvent 3 Mo. Aussi utilisée pour les photos des élus (migration 29, 800 px).
 */
export async function reduireImage(fichier: File, coteMax: number = IMAGE_COTE_MAX): Promise<Blob | null> {
  try {
    const image = await createImageBitmap(fichier);
    const echelle = Math.min(1, coteMax / Math.max(image.width, image.height));
    const largeur = Math.max(1, Math.round(image.width * echelle));
    const hauteur = Math.max(1, Math.round(image.height * echelle));
    const toile = document.createElement("canvas");
    toile.width = largeur;
    toile.height = hauteur;
    const contexte = toile.getContext("2d");
    if (!contexte) return null;
    // Fond blanc sous les zones transparentes (PNG) : le JPEG n'a pas de transparence.
    contexte.fillStyle = "white";
    contexte.fillRect(0, 0, largeur, hauteur);
    contexte.drawImage(image, 0, 0, largeur, hauteur);
    image.close();
    return await new Promise((resoudre) => toile.toBlob((b) => resoudre(b), "image/jpeg", 0.85));
  } catch {
    return null;
  }
}

export function FormulaireEvenement({ valeurs, minDate }: { valeurs: ValeursEvenement | null; minDate: string }) {
  const [resultat, action, enCours] = useActionState<ResultatEvenement, FormData>(enregistrerEvenement, null);
  const [erreurLocale, setErreurLocale] = useState<string | null>(null);
  const [preparation, setPreparation] = useState(false);
  const [apercu, setApercu] = useState<string | null>(valeurs?.imageUrl ?? null);
  const [retirer, setRetirer] = useState(false);
  const champImage = useRef<HTMLInputElement>(null);

  // Aperçu local de l'image choisie : libéré quand il change.
  useEffect(() => {
    return () => {
      if (apercu?.startsWith("blob:")) URL.revokeObjectURL(apercu);
    };
  }, [apercu]);

  function choisirImage(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setErreurLocale(null);
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setErreurLocale("Choisissez une image (JPEG, PNG ou WebP).");
      e.target.value = "";
      return;
    }
    setRetirer(false);
    setApercu(URL.createObjectURL(f));
  }

  async function soumettre(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErreurLocale(null);
    const donnees = new FormData(e.currentTarget);
    const f = donnees.get("image");
    if (f instanceof File && f.size > 0) {
      setPreparation(true);
      const reduite = await reduireImage(f);
      setPreparation(false);
      if (!reduite) return setErreurLocale("Cette image n'a pas pu être lue. Essayez une photo JPEG ou PNG.");
      if (reduite.size > IMAGE_MAX_OCTETS) return setErreurLocale("Image trop lourde, même réduite (3 Mo au plus).");
      donnees.set("image", reduite, "image.jpg");
    } else {
      donnees.delete("image");
    }
    startTransition(() => action(donnees));
  }

  const occupe = enCours || preparation;
  const erreur = erreurLocale ?? (resultat && !resultat.ok ? resultat.erreur : null);
  const imageVisible = apercu && !retirer;

  return (
    <form onSubmit={(e) => void soumettre(e)} className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="formulaire-evenement">
      {valeurs ? <input type="hidden" name="id" value={valeurs.id} /> : null}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="titre-evenement" className={classeLibelle}>Titre</label>
        <input id="titre-evenement" name="titre" required maxLength={TITRE_MAX} defaultValue={valeurs?.titre} placeholder="Ex. : Repas de fin d'année" className={classeChamp} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="date-evenement" className={classeLibelle}>Date</label>
          <input id="date-evenement" name="date" type="date" required min={valeurs ? undefined : minDate} defaultValue={valeurs?.date} className={classeChamp} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="heure-evenement" className={classeLibelle}>Heure</label>
          <input id="heure-evenement" name="heure" type="time" required defaultValue={valeurs?.heure ?? "19:00"} className={classeChamp} />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="lieu-evenement" className={classeLibelle}>Lieu</label>
        <input id="lieu-evenement" name="lieu" required maxLength={LIEU_MAX} defaultValue={valeurs?.lieu} placeholder="Ex. : Restaurant Le Central, Lyon" className={classeChamp} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="description-evenement" className={classeLibelle}>
          Description <span className="font-normal text-kl-muted">(facultative)</span>
        </label>
        <textarea id="description-evenement" name="description" rows={4} maxLength={DESCRIPTION_MAX} defaultValue={valeurs?.description} placeholder="Programme, tarif, ce qu'il faut apporter…" className={classeZone} />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className={cn(classeLibelle, "mb-1.5")}>Image mise en avant <span className="font-normal text-kl-muted">(facultative)</span></legend>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex aspect-[16/9] w-full shrink-0 items-center justify-center overflow-hidden rounded-kl-control border border-dashed border-kl-line-strong bg-kl-surface-2 text-kl-muted sm:w-56">
            {imageVisible ? (
              // Aperçu (fichier local ou URL signée du bucket privé) : pas d'optimisation d'image de Next.js.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={apercu} alt="" className="size-full object-cover" data-testid="apercu-image" />
            ) : (
              <ImagePlus aria-hidden className="size-8" />
            )}
          </div>
          <div className="flex flex-col gap-2 text-sm">
            <input ref={champImage} id="image-evenement" name="image" type="file" accept="image/jpeg,image/png,image/webp" onChange={choisirImage} className="max-w-full text-sm" aria-describedby="aide-image" />
            <p id="aide-image" className="text-xs text-kl-muted">JPEG, PNG ou WebP. Format paysage conseillé ; l&apos;image est réduite avant l&apos;envoi.</p>
            {valeurs?.aUneImage ? (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="retirer_image"
                  checked={retirer}
                  onChange={(e) => {
                    setRetirer(e.target.checked);
                    if (e.target.checked && champImage.current) {
                      champImage.current.value = "";
                      setApercu(valeurs.imageUrl);
                    }
                  }}
                />
                Retirer l&apos;image
              </label>
            ) : null}
          </div>
        </div>
      </fieldset>

      <label className="flex items-start gap-3 rounded-kl-control border border-kl-line p-3">
        <input type="checkbox" name="inscriptions" defaultChecked={valeurs?.inscriptions ?? false} className="mt-1 size-4" data-testid="case-inscriptions" />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">Ouvrir les inscriptions</span>
          <span className="text-sm text-kl-text-2">
            Les salariés s&apos;inscrivent depuis l&apos;accueil ; vous voyez la liste des inscrits. Fermer les inscriptions garde les inscrits.
          </span>
        </span>
      </label>

      {erreur ? <p role="alert" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-danger">{erreur}</p> : null}
      {resultat?.ok ? (
        <p role="status" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm" data-testid="evenement-resultat">
          Événement enregistré.
        </p>
      ) : null}

      <button type="submit" disabled={occupe} className={cn(classeBouton, "sm:w-auto sm:self-start sm:px-8")}>
        {preparation ? "Préparation de l'image…" : enCours ? "Enregistrement…" : valeurs ? "Enregistrer les modifications" : "Publier l'événement"}
      </button>
    </form>
  );
}

export function SuppressionEvenement({ id, titre, inscrits }: { id: string; titre: string; inscrits: number }) {
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  function confirmer() {
    setErreur(null);
    demarrer(async () => {
      const r = await supprimerEvenement(id);
      if (r && !r.ok) setErreur(r.erreur);
    });
  }
  return (
    <AlertDialog.Root
      open={ouvert}
      onOpenChange={(o) => {
        setOuvert(o);
        setErreur(null);
      }}
    >
      <AlertDialog.Trigger className={cn(classePetitBoutonDanger, "self-start")}>Supprimer l&apos;événement</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={classeFond} />
        <AlertDialog.Popup className={classeFenetre}>
          <AlertDialog.Title className={classeSection}>Supprimer « {titre} » ?</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-muted-foreground">
            L&apos;événement disparaît de l&apos;accueil
            {inscrits > 0 ? `, avec ses ${inscrits} inscription${inscrits > 1 ? "s" : ""}` : ""}. Cette action est définitive.
          </AlertDialog.Description>
          {erreur ? <p role="alert" className="text-sm text-kl-danger">{erreur}</p> : null}
          <div className="flex gap-3">
            <AlertDialog.Close className={classeBoutonSecondaire}>Annuler</AlertDialog.Close>
            <button type="button" onClick={confirmer} disabled={enCours} className={classeBoutonDanger}>
              Supprimer
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
