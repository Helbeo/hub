"use client";

// Formulaire « Nouveau client » (migration 22) : type, nom, sous-domaine (proposé
// d'après le nom tant qu'il n'est pas modifié), couleur, domaines e-mail, modules et
// adresse du premier admin. Après la création : récapitulatif, lien de connexion et
// message prêt à envoyer au premier admin.
import { useActionState, useState } from "react";
import Link from "next/link";
import { creerClient, reessayerKollex, type ClientCree, type ResultatCreation } from "@/app/plateforme/actions";
import { Copier, Lien } from "@/components/admin/commun";
import { classeBouton, classeBoutonSecondaire, classeChamp, classeLibelle, classeSection } from "@/components/ecran-cse";
import { MODULES_EXTERNES } from "@/lib/modules-regles";
import type { ResultatKollex } from "@/lib/kollex-regles";
import { COULEUR_PAR_DEFAUT, TYPES_CLIENT, libelleType, suggestionSousDomaine, type TypeClient } from "@/lib/clients-regles";
import type { ModuleCatalogue } from "@/lib/super-admin";
import { cn } from "@/lib/utils";

const classeZone =
  "min-h-20 w-full min-w-0 resize-y rounded-kl-control border border-kl-line bg-kl-surface px-3 py-2.5 text-base leading-relaxed text-kl-text outline-none placeholder:text-kl-muted focus-visible:border-kl-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus";

export function FormulaireClient({ modules, domaine, kollexAuto }: { modules: ModuleCatalogue[]; domaine: string | null; kollexAuto: boolean }) {
  const [resultat, action, enCours] = useActionState<ResultatCreation, FormData>(creerClient, null);

  if (resultat?.ok) {
    const c = resultat.client;
    return (
      <section className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="client-cree">
        <div className="flex flex-col gap-1">
          <h2 className={classeSection}>{libelleType(c.type)} « {c.nom} » {c.type === "societe" ? "créée" : "créé"}</h2>
          <p className="text-sm text-kl-text-2">
            Adresse : {c.lienAccueil ?? c.sousDomaine}. Invitation admin pour <strong>{c.email}</strong>, valable jusqu&apos;au {c.expireLe}.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <p className={classeLibelle}>Page de connexion à transmettre au premier admin</p>
          {c.lienConnexion ? <Lien lien={c.lienConnexion} /> : null}
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className={classeLibelle}>Message à lui envoyer</p>
            <Copier texte={c.message} libelle="Copier le message" />
          </div>
          <pre className="whitespace-pre-wrap rounded-kl-control bg-kl-surface-2 px-3 py-2.5 font-sans text-sm text-kl-text" data-testid="message-admin">{c.message}</pre>
          <p className="text-xs text-kl-muted">
            Un e-mail de connexion (lien et code, valables 15 minutes) vient de lui être envoyé. Passé ce délai, elle en redemande un en
            saisissant son adresse sur la page de connexion.
          </p>
        </div>
        {c.kollex ? <EtatKollex client={c} initial={c.kollex} /> : null}
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link href="/" className={cn(classeBouton, "sm:w-auto sm:px-6")}>Voir les clients</Link>
          <a href="/nouveau" className={cn(classeBoutonSecondaire, "sm:w-auto sm:px-6")}>Créer un autre client</a>
        </div>
      </section>
    );
  }

  return <Formulaire modules={modules} domaine={domaine} kollexAuto={kollexAuto} action={action} enCours={enCours} erreur={resultat && !resultat.ok ? resultat.erreur : null} />;
}

function Formulaire({
  modules,
  domaine,
  kollexAuto,
  action,
  enCours,
  erreur,
}: {
  modules: ModuleCatalogue[];
  domaine: string | null;
  kollexAuto: boolean;
  action: (formData: FormData) => void;
  enCours: boolean;
  erreur: string | null;
}) {
  const [type, setType] = useState<TypeClient>("cse");
  const [nom, setNom] = useState("");
  const [sousDomaine, setSousDomaine] = useState("");
  const [sousDomaineModifie, setSousDomaineModifie] = useState(false);
  const [couleur, setCouleur] = useState(COULEUR_PAR_DEFAUT);
  // Champs contrôlés : après un refus, React vide les champs libres d'un formulaire envoyé.
  const [domaines, setDomaines] = useState("");
  const [choisis, setChoisis] = useState<string[]>([]);
  const [email, setEmail] = useState("");
  const sd = sousDomaineModifie ? sousDomaine : suggestionSousDomaine(nom);

  return (
    <form action={action} className="flex flex-col gap-5 rounded-kl-panel bg-kl-surface p-4 sm:p-5">
      <fieldset className="flex flex-col gap-2">
        <legend className={cn(classeLibelle, "mb-2")}>Type de client</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {TYPES_CLIENT.map((t) => (
            <label
              key={t.code}
              className={cn(
                "flex cursor-pointer flex-col gap-1 rounded-kl-control border p-3 text-sm",
                type === t.code ? "border-kl-accent bg-kl-surface-2" : "border-kl-line",
              )}
            >
              <span className="flex items-center gap-2 font-semibold text-kl-text">
                <input type="radio" name="type" value={t.code} checked={type === t.code} onChange={() => setType(t.code)} className="accent-kl-accent" />
                {t.libelle}
              </span>
              <span className="text-kl-text-2">{t.aide}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="nom-client" className={classeLibelle}>Nom affiché</label>
        <input
          id="nom-client"
          name="nom"
          required
          maxLength={120}
          value={nom}
          onChange={(e) => setNom(e.target.value)}
          placeholder={type === "cse" ? "Ex. : CSE Acme" : "Ex. : Acme"}
          className={classeChamp}
        />
        <p className="text-xs text-kl-muted">Sur la page de connexion, l&apos;accueil et les affiches.</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="sous-domaine" className={classeLibelle}>Sous-domaine</label>
        <div className="flex items-center gap-2">
          <input
            id="sous-domaine"
            name="sous_domaine"
            required
            minLength={3}
            maxLength={40}
            pattern="[a-z0-9][a-z0-9\-]{1,38}[a-z0-9]"
            value={sd}
            onChange={(e) => {
              setSousDomaineModifie(true);
              setSousDomaine(e.target.value.toLowerCase());
            }}
            className={cn(classeChamp, "min-w-0 flex-1")}
          />
          {domaine ? <span className="shrink-0 text-sm text-kl-muted">.{domaine}</span> : null}
        </div>
        <p className="text-xs text-kl-muted">
          Lettres minuscules, chiffres et tirets. À bien choisir : le changer plus tard casse les liens envoyés et les affiches imprimées.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="couleur" className={classeLibelle}>Couleur</label>
        <div className="flex items-center gap-3">
          <input
            id="couleur"
            name="couleur"
            type="color"
            value={couleur}
            onChange={(e) => setCouleur(e.target.value)}
            className="h-11 w-16 cursor-pointer rounded-kl-control border border-kl-line bg-kl-surface"
          />
          <code className="text-sm text-kl-text-2">{couleur}</code>
        </div>
        <p className="text-xs text-kl-muted">Couleur de la page de connexion et de l&apos;accueil.</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="domaines" className={classeLibelle}>Domaines e-mail autorisés (facultatif)</label>
        <textarea id="domaines" name="domaines" rows={2} value={domaines} onChange={(e) => setDomaines(e.target.value)} placeholder="Ex. : acme.fr, acme-group.com" className={classeZone} />
        <p className="text-xs text-kl-muted">
          Toute adresse de ces domaines pourra entrer sans invitation. Seulement si tous ses porteurs sont des salariés du client ; jamais un domaine grand public (gmail.com…). Sans domaine : on n&apos;entre que par invitation.
        </p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className={cn(classeLibelle, "mb-2")}>Modules</legend>
        {modules.length === 0 ? <p className="text-sm text-kl-muted">Aucun module au catalogue.</p> : null}
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {modules.map((m) => (
            <label key={m.code} className="flex min-h-11 items-center gap-2 text-sm text-kl-text">
              <input
                type="checkbox"
                name="modules"
                value={m.code}
                checked={choisis.includes(m.code)}
                onChange={(e) => setChoisis((l) => (e.target.checked ? [...l, m.code] : l.filter((x) => x !== m.code)))}
                className="size-4 accent-kl-accent"
              />
              {m.name}
            </label>
          ))}
        </div>
        <p className="text-xs text-kl-muted">Les applications ouvertes au client. Modifiable plus tard dans « Clients » ; son admin choisit lesquelles afficher aux salariés.</p>
        {choisis.includes("kollex") ? (
          kollexAuto ? (
            <p role="note" data-testid="kollex-auto" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-text-2">
              Le CSE sera aussi créé dans Kollex ({sd || "<sous-domaine>"}.{MODULES_EXTERNES.kollex}), avec le même premier admin.
            </p>
          ) : (
            <RappelKollex sousDomaine={sd} testId="rappel-kollex" />
          )
        ) : null}
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="email-admin" className={classeLibelle}>Adresse e-mail du premier admin</label>
        <input
          id="email-admin"
          name="email_admin"
          type="email"
          required
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={classeChamp}
        />
        <p className="text-xs text-kl-muted">
          Invitation nominative, valable 30 jours. Cette personne devient admin à sa première connexion et invite ensuite les salariés.
        </p>
      </div>

      {erreur ? <p role="alert" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-danger">{erreur}</p> : null}

      <button type="submit" disabled={enCours} className={cn(classeBouton, "sm:w-auto sm:self-start sm:px-8")}>
        {enCours ? "Création…" : type === "cse" ? "Créer le CSE" : "Créer la société"}
      </button>
    </form>
  );
}

/** Récapitulatif : résultat de la création du CSE dans Kollex, avec « Réessayer » en cas d'échec. */
function EtatKollex({ client, initial }: { client: ClientCree; initial: ResultatKollex }) {
  const [resultat, action, enCours] = useActionState<ResultatKollex | null, FormData>(reessayerKollex, null);
  const etat = resultat ?? initial;
  if (etat.statut === "non_configure") return <RappelKollex sousDomaine={client.sousDomaine} testId="rappel-kollex-cree" />;
  if (etat.statut === "cree") {
    return (
      <p role="status" data-testid="kollex-cree" className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-text-2">
        <strong className="text-kl-text">Kollex :</strong>{" "}
        {etat.cseExistait ? "le CSE existait déjà, il est gardé tel quel" : "CSE créé"} ({client.sousDomaine}.{MODULES_EXTERNES.kollex}). {client.email}{" "}
        y est admin dès sa première connexion (lien de connexion demandé sur Kollex).
      </p>
    );
  }
  return (
    <form action={action} data-testid="kollex-erreur" className="flex flex-col gap-2 rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-text-2">
      <p role="alert">
        <strong className="text-kl-text">Kollex :</strong> {etat.erreur} Le client est bien créé dans le HUB.
      </p>
      <input type="hidden" name="sous_domaine" value={client.sousDomaine} />
      <input type="hidden" name="nom" value={client.nom} />
      <input type="hidden" name="email_admin" value={client.email} />
      <input type="hidden" name="domaines" value={client.domaines.join(",")} />
      <button type="submit" disabled={enCours} className={cn(classeBoutonSecondaire, "sm:w-auto sm:px-6")}>
        {enCours ? "Création dans Kollex…" : "Réessayer la création dans Kollex"}
      </button>
    </form>
  );
}

/**
 * Kollex a sa propre base et ses propres comptes (en attendant sa migration dans le
 * HUB) : créer le client ici n'y crée rien. Sans création côté Kollex, la tuile ouvre
 * une page « Ce CSE n'existe pas ».
 */
function RappelKollex({ sousDomaine, testId }: { sousDomaine: string; testId: string }) {
  const adresse = `${sousDomaine || "<sous-domaine>"}.${MODULES_EXTERNES.kollex}`;
  return (
    <p role="note" data-testid={testId} className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-text-2">
      <strong className="text-kl-text">À faire à part pour Kollex :</strong> créer le CSE sur Kollex avec le même sous-domaine ({adresse}).
      La création automatique n&apos;est pas configurée sur ce serveur (variables Kollex, voir docs/vercel-setup.md) ; sans cela, la tuile Kollex
      affiche « Ce CSE n&apos;existe pas ». Le premier admin se connecte aussi une première fois sur Kollex.
    </p>
  );
}
