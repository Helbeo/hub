"use client";

// Rubrique « Vos élus » (migration 29) : formulaires de l'admin (élu avec photo réduite
// dans le navigateur, commission avec ses membres et sa présidence, contact du CSE) et
// suppressions avec confirmation.
import { startTransition, useActionState, useEffect, useRef, useState, useTransition } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { UserRound } from "lucide-react";
import {
  enregistrerCommission,
  enregistrerContact,
  enregistrerElu,
  supprimerCommission,
  supprimerElu,
  type ResultatElus,
} from "@/app/admin/elus/actions";
import { classeBoutonDanger, classeFenetre, classeFond, classePetitBoutonDanger } from "@/components/admin/commun";
import { reduireImage } from "@/components/admin/evenements-admin";
import { classeBouton, classeBoutonSecondaire, classeChamp, classeLibelle, classeSection } from "@/components/ecran-cse";
import {
  COLLEGE_MAX,
  COMMISSION_DESCRIPTION_MAX,
  COMMISSION_NOM_MAX,
  FONCTION_MAX,
  LIEU_MAX,
  MANDATS,
  NOM_MAX,
  PERMANENCES_MAX,
  POSTE_MAX,
  SYNDICAT_MAX,
  libelleMandat,
  type ContactCse,
} from "@/lib/elus-regles";
import { IMAGE_MAX_OCTETS } from "@/lib/evenements-regles";
import { cn } from "@/lib/utils";

const classeZone =
  "min-h-24 w-full min-w-0 resize-y rounded-kl-control border border-kl-line bg-kl-surface px-3 py-2.5 text-base leading-relaxed text-kl-text outline-none placeholder:text-kl-muted focus-visible:border-kl-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus";

const facultatif = <span className="font-normal text-kl-muted">(facultatif)</span>;
/** Plus grand côté d'une photo d'élu après réduction (portrait affiché en petit). */
const PHOTO_COTE_MAX = 800;

function Message({ resultat, erreurLocale, ok, testid }: { resultat: ResultatElus; erreurLocale?: string | null; ok: string; testid: string }) {
  const erreur = erreurLocale ?? (resultat && !resultat.ok ? resultat.erreur : null);
  if (erreur) return <p role="alert" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-danger">{erreur}</p>;
  if (resultat?.ok) {
    return (
      <p role="status" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm" data-testid={testid}>
        {ok}
      </p>
    );
  }
  return null;
}

// -----------------------------------------------------------------------------
// Élu
// -----------------------------------------------------------------------------
export type ValeursElu = {
  id: string;
  nom: string;
  mandat: string;
  fonction: string;
  college: string;
  syndicat: string;
  poste: string;
  email: string;
  telephone: string;
  photoUrl: string | null;
  aUnePhoto: boolean;
};

function Champ({ id, nom, libelle, aide, ...props }: { id: string; nom: string; libelle: React.ReactNode; aide?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={classeLibelle}>{libelle}</label>
      <input id={id} name={nom} className={classeChamp} aria-describedby={aide ? `${id}-aide` : undefined} {...props} />
      {aide ? <p id={`${id}-aide`} className="text-xs text-kl-muted">{aide}</p> : null}
    </div>
  );
}

export function FormulaireElu({ valeurs }: { valeurs: ValeursElu | null }) {
  const [resultat, action, enCours] = useActionState<ResultatElus, FormData>(enregistrerElu, null);
  const [erreurLocale, setErreurLocale] = useState<string | null>(null);
  const [preparation, setPreparation] = useState(false);
  const [apercu, setApercu] = useState<string | null>(valeurs?.photoUrl ?? null);
  const [retirer, setRetirer] = useState(false);
  const champPhoto = useRef<HTMLInputElement>(null);

  // Aperçu local de la photo choisie : libéré quand il change.
  useEffect(() => {
    return () => {
      if (apercu?.startsWith("blob:")) URL.revokeObjectURL(apercu);
    };
  }, [apercu]);

  function choisirPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setErreurLocale(null);
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setErreurLocale("Choisissez une photo (JPEG, PNG ou WebP).");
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
    const f = donnees.get("photo");
    if (f instanceof File && f.size > 0) {
      setPreparation(true);
      const reduite = await reduireImage(f, PHOTO_COTE_MAX);
      setPreparation(false);
      if (!reduite) return setErreurLocale("Cette photo n'a pas pu être lue. Essayez une photo JPEG ou PNG.");
      if (reduite.size > IMAGE_MAX_OCTETS) return setErreurLocale("Photo trop lourde, même réduite (3 Mo au plus).");
      donnees.set("photo", reduite, "photo.jpg");
    } else {
      donnees.delete("photo");
    }
    startTransition(() => action(donnees));
  }

  const occupe = enCours || preparation;
  const photoVisible = apercu && !retirer;

  return (
    <form onSubmit={(e) => void soumettre(e)} className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="formulaire-elu">
      {valeurs ? <input type="hidden" name="id" value={valeurs.id} /> : null}

      <Champ id="nom-elu" nom="nom" libelle="Prénom et nom" required maxLength={NOM_MAX} defaultValue={valeurs?.nom} placeholder="Ex. : Chloé Durand" autoComplete="off" />

      <fieldset className="flex flex-col gap-2">
        <legend className={cn(classeLibelle, "mb-1.5")}>Mandat</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {MANDATS.map((m, i) => (
            <label key={m.code} className="flex items-center gap-2 rounded-kl-control border border-kl-line p-3 text-sm has-checked:border-kl-focus">
              <input type="radio" name="mandat" value={m.code} required defaultChecked={valeurs ? valeurs.mandat === m.code : i === 0} />
              {m.singulier}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Champ
          id="fonction-elu"
          nom="fonction"
          libelle={<>Fonction {facultatif}</>}
          maxLength={FONCTION_MAX}
          defaultValue={valeurs?.fonction}
          placeholder="Ex. : Secrétaire, Trésorière…"
          aide="Les élus qui ont une fonction s'affichent en premier."
        />
        <Champ id="poste-elu" nom="poste" libelle={<>Poste, service ou site {facultatif}</>} maxLength={POSTE_MAX} defaultValue={valeurs?.poste} placeholder="Ex. : Logistique, site de Lyon" />
        <Champ id="college-elu" nom="college" libelle={<>Collège {facultatif}</>} maxLength={COLLEGE_MAX} defaultValue={valeurs?.college} placeholder="Ex. : Cadres" />
        <Champ id="syndicat-elu" nom="syndicat" libelle={<>Syndicat ou liste {facultatif}</>} maxLength={SYNDICAT_MAX} defaultValue={valeurs?.syndicat} placeholder="Ex. : Liste unie" />
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className={cn(classeLibelle, "mb-1")}>Contact affiché aux salariés {facultatif}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ id="email-elu" nom="email" libelle="E-mail" type="email" maxLength={254} defaultValue={valeurs?.email} placeholder="prenom.nom@entreprise.fr" autoComplete="off" />
          <Champ id="telephone-elu" nom="telephone" libelle="Téléphone" type="tel" maxLength={30} defaultValue={valeurs?.telephone} placeholder="06 12 34 56 78" autoComplete="off" />
        </div>
        <p className="text-xs text-kl-muted">Ne renseignez que des coordonnées que l&apos;élu accepte de partager avec tous les salariés.</p>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className={cn(classeLibelle, "mb-1.5")}>Photo {facultatif}</legend>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-full border border-dashed border-kl-line-strong bg-kl-surface-2 text-kl-muted">
            {photoVisible ? (
              // Aperçu (fichier local ou URL signée du bucket privé) : pas d'optimisation d'image de Next.js.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={apercu} alt="" className="size-full object-cover" data-testid="apercu-photo" />
            ) : (
              <UserRound aria-hidden className="size-8" />
            )}
          </div>
          <div className="flex flex-col gap-2 text-sm">
            <input ref={champPhoto} id="photo-elu" name="photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={choisirPhoto} className="max-w-full text-sm" aria-describedby="aide-photo" />
            <p id="aide-photo" className="text-xs text-kl-muted">JPEG, PNG ou WebP. Portrait conseillé ; la photo est réduite avant l&apos;envoi. Sans photo : les initiales.</p>
            {valeurs?.aUnePhoto ? (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="retirer_photo"
                  checked={retirer}
                  onChange={(e) => {
                    setRetirer(e.target.checked);
                    if (e.target.checked && champPhoto.current) {
                      champPhoto.current.value = "";
                      setApercu(valeurs.photoUrl);
                    }
                  }}
                />
                Retirer la photo
              </label>
            ) : null}
          </div>
        </div>
      </fieldset>

      <Message resultat={resultat} erreurLocale={erreurLocale} ok="Élu enregistré." testid="elu-resultat" />

      <button type="submit" disabled={occupe} className={cn(classeBouton, "sm:w-auto sm:self-start sm:px-8")}>
        {preparation ? "Préparation de la photo…" : enCours ? "Enregistrement…" : valeurs ? "Enregistrer les modifications" : "Ajouter l'élu"}
      </button>
    </form>
  );
}

// -----------------------------------------------------------------------------
// Commission
// -----------------------------------------------------------------------------
export type ValeursCommission = { id: string; nom: string; description: string; membres: string[]; president: string | null };
export type EluChoix = { id: string; nom: string; mandat: string };

export function FormulaireCommission({ valeurs, elus }: { valeurs: ValeursCommission | null; elus: EluChoix[] }) {
  const [resultat, action, enCours] = useActionState<ResultatElus, FormData>(enregistrerCommission, null);
  const [membres, setMembres] = useState<string[]>(valeurs?.membres ?? []);
  const [president, setPresident] = useState<string>(valeurs?.president ?? "");

  function basculer(id: string, coche: boolean) {
    setMembres((m) => (coche ? [...m, id] : m.filter((x) => x !== id)));
    if (!coche && president === id) setPresident("");
  }

  return (
    <form action={action} className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="formulaire-commission">
      {valeurs ? <input type="hidden" name="id" value={valeurs.id} /> : null}

      <Champ id="nom-commission" nom="nom" libelle="Nom de la commission" required maxLength={COMMISSION_NOM_MAX} defaultValue={valeurs?.nom} placeholder="Ex. : Commission restauration" />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="description-commission" className={classeLibelle}>Son rôle {facultatif}</label>
        <textarea
          id="description-commission"
          name="description"
          rows={3}
          maxLength={COMMISSION_DESCRIPTION_MAX}
          defaultValue={valeurs?.description}
          placeholder="Ce que fait la commission, quand elle se réunit…"
          className={classeZone}
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className={cn(classeLibelle, "mb-1.5")}>Membres</legend>
        {elus.length === 0 ? (
          <p className="text-sm text-kl-text-2">Ajoutez d&apos;abord les élus : vous pourrez ensuite les rattacher à la commission.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {elus.map((e) => (
              <label key={e.id} className="flex items-center gap-2 rounded-kl-control border border-kl-line p-3 text-sm has-checked:border-kl-focus">
                <input type="checkbox" name="membres" value={e.id} checked={membres.includes(e.id)} onChange={(ev) => basculer(e.id, ev.target.checked)} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{e.nom}</span>
                  <span className="text-xs text-kl-muted">{libelleMandat(e.mandat)}</span>
                </span>
              </label>
            ))}
          </div>
        )}
      </fieldset>

      {membres.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="president-commission" className={classeLibelle}>Présidence {facultatif}</label>
          <select id="president-commission" name="president" value={president} onChange={(e) => setPresident(e.target.value)} className={classeChamp}>
            <option value="">Aucune</option>
            {elus
              .filter((e) => membres.includes(e.id))
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nom}
                </option>
              ))}
          </select>
        </div>
      ) : null}

      <Message resultat={resultat} ok="Commission enregistrée." testid="commission-resultat" />

      <button type="submit" disabled={enCours} className={cn(classeBouton, "sm:w-auto sm:self-start sm:px-8")}>
        {enCours ? "Enregistrement…" : valeurs ? "Enregistrer les modifications" : "Créer la commission"}
      </button>
    </form>
  );
}

// -----------------------------------------------------------------------------
// Contact du CSE
// -----------------------------------------------------------------------------
export function FormulaireContact({ contact, titre }: { contact: ContactCse | null; titre: string }) {
  const [resultat, action, enCours] = useActionState<ResultatElus, FormData>(enregistrerContact, null);
  return (
    <form action={action} className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="formulaire-contact">
      <h2 className={classeSection}>{titre}</h2>
      <p className="text-sm text-kl-text-2">Affiché en haut de « Vos élus ». Laissez tout vide pour ne rien afficher.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ id="email-contact" nom="email" libelle="E-mail" type="email" maxLength={254} defaultValue={contact?.email ?? ""} placeholder="cse@entreprise.fr" autoComplete="off" />
        <Champ id="telephone-contact" nom="telephone" libelle="Téléphone" type="tel" maxLength={30} defaultValue={contact?.phone ?? ""} placeholder="01 23 45 67 89" autoComplete="off" />
      </div>
      <Champ id="lieu-contact" nom="lieu" libelle="Local" maxLength={LIEU_MAX} defaultValue={contact?.location ?? ""} placeholder="Ex. : Bâtiment B, 1er étage" />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="permanences-contact" className={classeLibelle}>Permanences</label>
        <textarea
          id="permanences-contact"
          name="permanences"
          rows={2}
          maxLength={PERMANENCES_MAX}
          defaultValue={contact?.office_hours ?? ""}
          placeholder="Ex. : le mardi de 12 h à 14 h"
          className={classeZone}
        />
      </div>
      <Message resultat={resultat} ok="Contact enregistré." testid="contact-resultat" />
      <button type="submit" disabled={enCours} className={cn(classeBouton, "sm:w-auto sm:self-start sm:px-8")}>
        {enCours ? "Enregistrement…" : "Enregistrer le contact"}
      </button>
    </form>
  );
}

// -----------------------------------------------------------------------------
// Suppressions (avec confirmation)
// -----------------------------------------------------------------------------
function Suppression({ bouton, titre, texte, supprimer }: { bouton: string; titre: string; texte: string; supprimer: () => Promise<{ ok: false; erreur: string } | undefined> }) {
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  function confirmer() {
    setErreur(null);
    demarrer(async () => {
      const r = await supprimer();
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
      <AlertDialog.Trigger className={cn(classePetitBoutonDanger, "self-start")}>{bouton}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={classeFond} />
        <AlertDialog.Popup className={classeFenetre}>
          <AlertDialog.Title className={classeSection}>{titre}</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-muted-foreground">{texte}</AlertDialog.Description>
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

export function SuppressionElu({ id, nom }: { id: string; nom: string }) {
  return (
    <Suppression
      bouton="Retirer l'élu"
      titre={`Retirer ${nom} ?`}
      texte="La fiche, sa photo et sa place dans les commissions sont supprimées. Cette action est définitive."
      supprimer={() => supprimerElu(id)}
    />
  );
}

export function SuppressionCommission({ id, nom }: { id: string; nom: string }) {
  return (
    <Suppression
      bouton="Supprimer la commission"
      titre={`Supprimer « ${nom} » ?`}
      texte="La commission disparaît de « Vos élus » ; les élus restent. Cette action est définitive."
      supprimer={() => supprimerCommission(id)}
    />
  );
}
