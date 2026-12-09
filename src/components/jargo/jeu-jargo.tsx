"use client";

// Écran de jeu JARGO (J1) : grille de 6 essais de 5 lettres, clavier AZERTY à l'écran et
// clavier physique. Chaque mot part au serveur (action jouerMot) qui le vérifie et renvoie
// les couleurs : le navigateur ne connaît jamais le mot du jour avant la fin de la partie.
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { ChartColumn, CircleHelp, Delete } from "lucide-react";
import { motion, useAnimationControls } from "motion/react";
import { jouerMot } from "@/app/(modules)/jargo/actions";
import { classeBoutonSecondaire, classeTitre, Message } from "@/components/ecran-cse";
import { CommentJouer, FOND, LIBELLE, Statistiques } from "@/components/jargo/modales-jargo";
import { CelebrationBadges, PanneauBadges } from "@/components/jargo/badges-jargo";
import { Carte, ComparaisonFin, PanneauAujourdhui, PanneauStats, PanneauVeille } from "@/components/jargo/panneaux-jargo";
import {
  CLAVIER,
  badgesACelebrer,
  badgesDuJour,
  badgesVus,
  calculerStats,
  couleurs,
  couleursClavier,
  formaterJour,
  lettreDeTouche,
  lireBadgesVus,
  resultatAPartager,
  type BadgeObtenu,
  type CodeBadge,
  type Couleur,
  type EtatJargo,
  type PartieJouee,
  type ResumeJargo,
} from "@/lib/jargo-regles";
import { cn } from "@/lib/utils";

// Badges déjà montrés dans ce navigateur (nombre d'obtentions par badge) : un badge n'est
// célébré qu'une fois, y compris ceux attribués le lendemain (classement définitif du CSE).
const CLE_BADGES_VUS = "jargo:badges-vus";

function lireVus() {
  try {
    return lireBadgesVus(window.localStorage.getItem(CLE_BADGES_VUS));
  } catch {
    return null; // Stockage refusé (navigation privée stricte) : pas de mémoire.
  }
}

function retenirVus(badges: readonly BadgeObtenu[]) {
  try {
    window.localStorage.setItem(CLE_BADGES_VUS, JSON.stringify(badgesVus(badges)));
  } catch {
    // Stockage refusé : la célébration pourra revenir, sans gravité.
  }
}

const classeIcone =
  "flex size-10 items-center justify-center rounded-kl-control text-kl-text-2 transition-colors hover:bg-kl-surface-2 hover:text-kl-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus";

export function JeuJargo({
  etatInitial,
  parties,
  resumeInitial,
}: {
  etatInitial: EtatJargo;
  parties: PartieJouee[];
  /** Résumé du CSE (J2) ; null s'il n'a pas pu être lu : le jeu reste jouable sans les panneaux. */
  resumeInitial: ResumeJargo | null;
}) {
  const [etat, setEtat] = useState(etatInitial);
  const [resume, setResume] = useState(resumeInitial);
  // Première visite (aucune partie jouée) : les règles s'ouvrent d'elles-mêmes.
  const [fenetre, setFenetre] = useState<"regles" | "stats" | null>(
    parties.length === 0 && etatInitial.guesses.length === 0 ? "regles" : null,
  );
  const stats = useMemo(() => calculerStats(parties, etat), [parties, etat]);
  const essaisDuJour = etat.status === "gagne" ? etat.guesses.length : etat.status === "perdu" ? 0 : null;
  const [saisie, setSaisie] = useState("");
  const [message, setMessage] = useState<{ type: "info" | "erreur"; texte: string } | null>(null);
  const [envoi, startTransition] = useTransition();
  const secousse = useAnimationControls();
  // Badges débloqués à célébrer, et fenêtre à ouvrir ensuite (statistiques en fin de partie).
  const [aCelebrer, setACelebrer] = useState<CodeBadge[]>([]);
  const [apresCelebration, setApresCelebration] = useState<"stats" | null>(null);

  // À l'arrivée : badges obtenus depuis la dernière visite (ex. « Top 10 % », attribué le
  // lendemain). Première visite avec ce navigateur : on retient l'existant sans rien célébrer.
  useEffect(() => {
    if (!resumeInitial) return;
    const vus = lireVus();
    if (vus === null) {
      retenirVus(resumeInitial.badges);
      return;
    }
    const nouveaux = badgesACelebrer(resumeInitial.badges, vus);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture du stockage du navigateur, absent au rendu serveur
    if (nouveaux.length) setACelebrer(nouveaux);
  }, [resumeInitial]);

  const fermerCelebration = useCallback(() => {
    if (resume) retenirVus(resume.badges);
    setACelebrer([]);
    if (apresCelebration) setFenetre(apresCelebration);
    setApresCelebration(null);
  }, [resume, apresCelebration]);

  const enCours = etat.status === "en_cours";
  const clavier = couleursClavier(etat.guesses);

  const refuser = useCallback(
    (texte: string) => {
      setMessage({ type: "erreur", texte });
      void secousse.start({ x: [0, -8, 8, -6, 6, 0], transition: { duration: 0.35 } });
    },
    [secousse],
  );

  const valider = useCallback(() => {
    if (!enCours || envoi) return;
    if (saisie.length < etat.length) {
      refuser(`Il faut un mot de ${etat.length} lettres.`);
      return;
    }
    const mot = saisie;
    startTransition(async () => {
      const r = await jouerMot(mot);
      if ("erreur" in r) {
        refuser(r.erreur);
        return;
      }
      setEtat(r.etat);
      if (r.resume) setResume(r.resume);
      setSaisie("");
      setMessage(null);
      // Partie terminée : d'abord les badges débloqués s'il y en a, puis les statistiques, à jour.
      if (r.etat.status !== "en_cours") {
        const nouveaux = r.resume ? badgesACelebrer(r.resume.badges, lireVus() ?? {}) : [];
        if (nouveaux.length) {
          setACelebrer(nouveaux);
          setApresCelebration("stats");
        } else {
          setFenetre("stats");
        }
      }
    });
  }, [enCours, envoi, saisie, etat.length, refuser]);

  const toucher = useCallback(
    (touche: string) => {
      if (!enCours || envoi) return;
      if (touche === "Entrée") return valider();
      setMessage(null);
      if (touche === "Effacer") return setSaisie((s) => s.slice(0, -1));
      setSaisie((s) => (s.length < etat.length ? s + touche : s));
    },
    [enCours, envoi, etat.length, valider],
  );

  // Clavier physique (ordinateur) : lettres, Entrée, Retour arrière.
  useEffect(() => {
    function auClavier(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (fenetre || aCelebrer.length) return; // Une fenêtre est ouverte : le clavier ne joue pas.
      const cible = e.target as HTMLElement | null;
      if (cible?.closest("input, textarea, [contenteditable]")) return;
      if (e.key === "Enter") {
        // Un bouton qui a le focus garde son comportement (Entrée = clic).
        if (cible?.closest("button")) return;
        e.preventDefault();
        toucher("Entrée");
      } else if (e.key === "Backspace") {
        e.preventDefault();
        toucher("Effacer");
      } else {
        const lettre = lettreDeTouche(e.key);
        if (lettre) toucher(lettre);
      }
    }
    window.addEventListener("keydown", auClavier);
    return () => window.removeEventListener("keydown", auClavier);
  }, [toucher, fenetre, aCelebrer.length]);

  const lignes = Array.from({ length: etat.max_attempts }, (_, i) => {
    const essai = etat.guesses[i];
    if (essai) return { mot: essai.word, couleurs: couleurs(essai.pattern), active: false };
    const active = enCours && i === etat.guesses.length;
    return { mot: active ? saisie : "", couleurs: null, active };
  });

  return (
    <section
      data-module="jargo"
      data-testid="module-jargo"
      // Ordinateur : trois colonnes (le CSE à gauche, le jeu au centre, le joueur à droite).
      // Téléphone : le jeu d'abord, les panneaux dessous.
      className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)_minmax(0,1fr)] lg:items-start lg:gap-8"
    >
      <div className="flex flex-col gap-5 lg:col-start-2 lg:row-start-1">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1 className={classeTitre}>JARGO</h1>
            <p className="text-sm text-kl-muted">Mot du {formaterJour(etat.day)}</p>
          </div>
          <div className="flex gap-1">
            <button type="button" onClick={() => setFenetre("regles")} aria-label="Comment jouer ?" className={classeIcone}>
              <CircleHelp aria-hidden className="size-6" />
            </button>
            <button type="button" onClick={() => setFenetre("stats")} aria-label="Statistiques" className={classeIcone}>
              <ChartColumn aria-hidden className="size-6" />
            </button>
          </div>
        </div>

        <CommentJouer ouverte={fenetre === "regles"} onFermer={() => setFenetre(null)} />
        <Statistiques
          ouverte={fenetre === "stats"}
          onFermer={() => setFenetre(null)}
          stats={stats}
          essaisDuJour={essaisDuJour}
        />
        <CelebrationBadges codes={aCelebrer} onFermer={fermerCelebration} />

        <div role="grid" aria-label="Grille des essais" className="mx-auto grid w-full max-w-[19rem] gap-1.5 lg:max-w-[21rem]">
          {lignes.map((ligne, i) => (
            <motion.div
              key={i}
              role="row"
              aria-label={`Essai ${i + 1}`}
              animate={ligne.active ? secousse : undefined}
              className="grid grid-cols-5 gap-1.5"
            >
              {Array.from({ length: etat.length }, (_, j) => {
                const lettre = ligne.mot[j] ?? "";
                const c = ligne.couleurs?.[j];
                return (
                  <div
                    key={j}
                    role="gridcell"
                    aria-label={lettre ? `${lettre}${c ? `, ${LIBELLE[c]}` : ""}` : "vide"}
                    className={cn(
                      "flex aspect-square items-center justify-center rounded-kl-control border-2 font-display text-[28px] leading-none font-extrabold uppercase transition-colors duration-300",
                      c ? FOND[c] : lettre ? "border-kl-muted text-kl-text" : "border-kl-line text-kl-text",
                    )}
                  >
                    {lettre}
                  </div>
                );
              })}
            </motion.div>
          ))}
        </div>

        <div aria-live="polite" className="min-h-11">
          {message ? <Message type={message.type}>{message.texte}</Message> : null}
          {envoi ? <p className="text-center text-sm text-kl-muted">Vérification…</p> : null}
        </div>

        {enCours ? (
          <Clavier couleurs={clavier} desactive={envoi} onTouche={toucher} />
        ) : (
          <Fin etat={etat} resume={resume} onStats={() => setFenetre("stats")} />
        )}
      </div>

      {resume ? (
        <>
          <aside aria-label="Le CSE" className="flex flex-col gap-4 lg:col-start-1 lg:row-start-1">
            <PanneauAujourdhui jour={resume.aujourdhui} />
            {/* Ordinateur : la comparaison de fin de partie est ici, pas sous la grille. */}
            {essaisDuJour !== null ? (
              <Carte titre="Votre partie face au CSE" className="hidden lg:flex">
                <ComparaisonFin jour={resume.aujourdhui} nouveaux={badgesDuJour(resume.badges, etat.day)} essais={essaisDuJour} />
              </Carte>
            ) : null}
            <PanneauVeille hier={resume.hier} />
          </aside>
          <aside aria-label="Mes résultats" className="flex flex-col gap-4 lg:col-start-3 lg:row-start-1">
            {/* Téléphone : les statistiques restent dans leur fenêtre (icône en haut). */}
            <PanneauStats stats={stats} className="hidden lg:flex" />
            <PanneauBadges badges={resume.badges} jour={etat.day} />
          </aside>
        </>
      ) : null}
    </section>
  );
}

function Clavier({
  couleurs: couleursLettres,
  desactive,
  onTouche,
}: {
  couleurs: Map<string, Couleur>;
  desactive: boolean;
  onTouche: (touche: string) => void;
}) {
  return (
    <div aria-label="Clavier" className="flex flex-col gap-1.5 select-none">
      {CLAVIER.map((rangee, i) => (
        <div key={i} className="flex justify-center gap-1">
          {rangee.map((touche) => {
            const speciale = touche === "Entrée" || touche === "Effacer";
            const c = couleursLettres.get(touche);
            return (
              <button
                key={touche}
                type="button"
                disabled={desactive}
                onClick={() => onTouche(touche)}
                // À la souris ou au doigt, la touche ne prend pas le focus : Entrée au clavier
                // physique valide alors le mot au lieu de rejouer la dernière touche cliquée.
                onPointerDown={(e) => e.preventDefault()}
                aria-label={speciale ? touche : `${touche}${c ? `, ${LIBELLE[c]}` : ""}`}
                className={cn(
                  "flex min-h-[52px] items-center justify-center rounded-[8px] border text-[15px] font-semibold transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus disabled:opacity-60",
                  speciale ? "flex-[1.6] px-1 text-[13px]" : "flex-1",
                  c ? FOND[c] : "border-kl-line bg-kl-surface-2 text-kl-text hover:bg-kl-line",
                )}
              >
                {touche === "Effacer" ? <Delete aria-hidden className="size-5" /> : touche}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Fin({ etat, resume, onStats }: { etat: EtatJargo; resume: ResumeJargo | null; onStats: () => void }) {
  const [copie, setCopie] = useState(false);
  const gagne = etat.status === "gagne";
  async function partager() {
    try {
      await navigator.clipboard.writeText(resultatAPartager(etat));
      setCopie(true);
    } catch {
      setCopie(false);
    }
  }
  return (
    <div className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-5 text-center" data-testid="jargo-fin">
      <p className="font-display text-[22px] leading-[1.2] font-bold">
        {gagne ? `Bravo, trouvé en ${etat.guesses.length} essai${etat.guesses.length > 1 ? "s" : ""} !` : "Perdu pour aujourd'hui."}
      </p>
      {etat.solution ? (
        <p className="text-kl-text-2">
          Le mot du jour : <strong className="font-display tracking-[0.12em] text-kl-text">{etat.solution}</strong>
        </p>
      ) : null}
      {/* Téléphone : comparaison aux autres ici ; ordinateur : dans le panneau de gauche. */}
      {resume ? (
        <div className="lg:hidden">
          <ComparaisonFin jour={resume.aujourdhui} nouveaux={badgesDuJour(resume.badges, etat.day)} essais={gagne ? etat.guesses.length : 0} />
        </div>
      ) : null}
      <p className="text-sm text-kl-muted">Un nouveau mot vous attend demain.</p>
      <button type="button" onClick={partager} className={classeBoutonSecondaire}>
        {copie ? "Résultat copié" : "Copier mon résultat"}
      </button>
      <button type="button" onClick={onStats} className={classeBoutonSecondaire}>
        Voir mes statistiques
      </button>
    </div>
  );
}
