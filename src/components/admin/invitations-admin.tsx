"use client";

// Invitations (T5c) : créer, copier le lien, révoquer (avec confirmation).
// Repris de Kollex (components/admin/invitation-manager.tsx), adapté au HUB.
import { useActionState, useState, useTransition } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Check, Copy } from "lucide-react";
import { creerInvitation, revoquerInvitation, type ResultatCreation } from "@/app/admin/invitations/actions";
import { classeBouton, classeBoutonSecondaire, classeChamp } from "@/components/ecran-cse";
import type { StatutInvitation } from "@/lib/invitations";

export type LigneInvitation = {
  id: string;
  type: "nominative" | "code";
  email: string | null;
  /** Code en clair si l'invitation est active ; sinon « DEMB-… ». */
  code: string;
  statut: StatutInvitation;
  utiliseePar: string | null;
  creePar: string;
  creeLe: string;
  expireLe: string;
  /** Lien à transmettre (invitation active seulement). */
  lien: string | null;
};

const LIBELLE_STATUT: Record<StatutInvitation, string> = {
  active: "Active",
  utilisee: "Utilisée",
  expiree: "Expirée",
  revoquee: "Révoquée",
};

const TON_STATUT: Record<StatutInvitation, string> = {
  active: "bg-emerald-100 text-emerald-900",
  utilisee: "bg-muted text-foreground",
  expiree: "bg-muted text-muted-foreground",
  revoquee: "bg-red-100 text-red-900",
};

const classePetitBouton =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-border px-3 text-sm font-medium hover:bg-accent";

function Copier({ texte, libelle = "Copier" }: { texte: string; libelle?: string }) {
  const [copie, setCopie] = useState(false);
  async function copier() {
    try {
      await navigator.clipboard.writeText(texte);
      setCopie(true);
      window.setTimeout(() => setCopie(false), 2000);
    } catch {
      // Presse-papiers indisponible : le lien reste sélectionnable à l'écran.
    }
  }
  return (
    <button type="button" onClick={() => void copier()} className={classePetitBouton}>
      {copie ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {copie ? "Copié" : libelle}
    </button>
  );
}

function Lien({ lien }: { lien: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 break-all rounded-md bg-muted px-2 py-1.5 text-xs" data-testid="lien">{lien}</code>
      <Copier texte={lien} />
    </div>
  );
}

function Creation({ bornes }: { bornes: { min: string; defaut: string; max: string } }) {
  const [resultat, action, enCours] = useActionState<ResultatCreation, FormData>(creerInvitation, null);
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <h2 className="text-lg font-semibold">Nouvelle invitation</h2>
      <form action={action} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span>Adresse e-mail (facultatif)</span>
          <input name="email" type="email" autoComplete="off" placeholder="prenom.nom@exemple.fr" className={classeChamp} />
          <span className="text-xs text-muted-foreground">
            Avec une adresse : invitation réservée à cette personne. Sans adresse : un code que vous transmettez vous-même.
          </span>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>Expire le</span>
          <input name="expiration" type="date" required min={bornes.min} max={bornes.max} defaultValue={bornes.defaut} className={classeChamp} />
          <span className="text-xs text-muted-foreground">30 jours par défaut, 90 au plus (jusqu&apos;à 23 h 59, heure de Paris).</span>
        </label>
        <button type="submit" disabled={enCours} className={classeBouton}>Créer l&apos;invitation</button>
      </form>
      {resultat?.ok === false ? (
        <p role="alert" className="rounded-lg bg-muted px-3 py-2.5 text-sm text-destructive">{resultat.erreur}</p>
      ) : null}
      {resultat?.ok ? (
        <div role="status" className="flex flex-col gap-2 rounded-lg bg-muted p-3 text-sm" data-testid="invitation-creee">
          {resultat.type === "code" ? (
            <>
              <p>
                Invitation créée. Code : <strong className="font-mono tracking-wider" data-testid="code-cree">{resultat.code}</strong>
              </p>
              <p>Transmettez ce lien à la personne :</p>
            </>
          ) : (
            <p>
              Invitation créée pour <strong>{resultat.email}</strong>. Envoyez-lui le lien de connexion de votre CSE : elle y saisit son adresse
              et rejoint le CSE.
            </p>
          )}
          {resultat.lien ? <Lien lien={resultat.lien} /> : null}
        </div>
      ) : null}
    </section>
  );
}

function Revocation({ ligne }: { ligne: LigneInvitation }) {
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const cible = ligne.type === "nominative" ? `pour ${ligne.email}` : ligne.code;
  function confirmer() {
    setErreur(null);
    demarrer(async () => {
      const r = await revoquerInvitation(ligne.id);
      if (r.ok) setOuvert(false);
      else setErreur(r.erreur);
    });
  }
  return (
    <AlertDialog.Root open={ouvert} onOpenChange={(o) => { setOuvert(o); setErreur(null); }}>
      <AlertDialog.Trigger className={`${classePetitBouton} text-destructive`}>Révoquer</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 bg-black/60" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 flex w-96 max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl border border-border bg-background p-5 shadow-xl">
          <AlertDialog.Title className="text-lg font-semibold">Révoquer l&apos;invitation {cible} ?</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-muted-foreground">
            Le lien ne permettra plus de rejoindre le CSE. Cette action est définitive.
          </AlertDialog.Description>
          {erreur ? <p role="alert" className="text-sm text-destructive">{erreur}</p> : null}
          <div className="flex gap-3">
            <AlertDialog.Close className={classeBoutonSecondaire}>Annuler</AlertDialog.Close>
            <button type="button" onClick={confirmer} disabled={enCours} className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-destructive px-4 font-semibold text-white hover:opacity-90">
              Confirmer la révocation
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

function Liste({ lignes }: { lignes: LigneInvitation[] }) {
  if (lignes.length === 0) return <p className="text-sm text-muted-foreground">Aucune invitation pour l&apos;instant.</p>;
  return (
    <ul className="flex flex-col divide-y divide-border rounded-xl border border-border" data-testid="invitations">
      {lignes.map((l) => (
        <li key={l.id} className="flex flex-col gap-2 p-4" data-testid="invitation" data-statut={l.statut}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TON_STATUT[l.statut]}`} data-testid="statut">
              {l.statut === "utilisee" && l.utiliseePar ? `Utilisée par ${l.utiliseePar}` : LIBELLE_STATUT[l.statut]}
            </span>
            <span className="text-xs text-muted-foreground">{l.type === "nominative" ? "Nominative" : "Code"}</span>
            {l.type === "nominative" ? <span className="text-sm font-medium">{l.email}</span> : null}
            <span className="font-mono text-sm tracking-wider" data-testid="code">{l.type === "code" ? l.code : ""}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Créée par {l.creePar} le {l.creeLe} · expire le {l.expireLe}
          </p>
          {l.statut === "active" ? (
            <div className="flex flex-col gap-2">
              {l.lien ? (
                <>
                  {l.type === "nominative" ? (
                    <p className="text-xs text-muted-foreground">Lien de connexion du CSE à envoyer à cette personne :</p>
                  ) : null}
                  <Lien lien={l.lien} />
                </>
              ) : null}
              <div>
                <Revocation ligne={l} />
              </div>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function InvitationsAdmin({ lignes, bornes }: { lignes: LigneInvitation[]; bornes: { min: string; defaut: string; max: string } }) {
  return (
    <div className="flex flex-col gap-6">
      <Creation bornes={bornes} />
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Invitations du CSE</h2>
        <Liste lignes={lignes} />
      </section>
    </div>
  );
}
