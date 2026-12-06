# Plan — P4a : écrans salarié (concours, à faire, saisie, « Je participe »)

Statut : **fusionné (PR 6), passé sur hub-dev le 06/12/2026.**

## 1. Écrans

- **`/pronos`** : « À pronostiquer » (les 5 prochaines questions à saisie ouverte sans prono, par ordre de clôture, lien direct vers la question), « Concours en cours » avec le nombre de questions à faire (« 3 à faire » / « À jour »), « Concours terminés ». Aucun concours : message d'attente.
- **`/pronos/[concours]`** : titre, barème en clair (« Score exact : 3 pts · Bon résultat : 1 pt », bonus d'écart s'il existe), règlement en vigueur dépliable. « À pronostiquer » : une carte par question ouverte (drapeaux libres de droits en émoji, phase, coup d'envoi ou clôture à l'heure de Paris). « Pronostics clos » : mon prono, mes points s'ils sont calculés, score final, « Match reporté » ou « Affiche pas encore connue ». Concours inconnu, d'un autre CSE, en brouillon ou identifiant mal formé : page introuvable.
- **Saisie** (`src/components/pronos/saisie-prono.tsx`) : score avec boutons − / + par équipe (0 à 99, zones tactiles de 44 px), choix unique, oui/non, nombre. « Enregistrer », puis « Modifier mon prono » jusqu'à la clôture.
- **Fenêtre « Je participe »** : au premier prono d'un concours (ou après une nouvelle version du règlement), elle affiche « Concours gratuit, sans mise », le texte du règlement et la case « J'accepte le règlement » ; le bouton « Je participe » n'est actif qu'une fois la case cochée, puis renvoie le prono avec la version acceptée (`p_accept_rules_version`). Participation, acceptation et prono sont enregistrés ensemble par la base (P1).
- Participant exclu : message « Votre participation est suspendue par l'organisateur. », pas de saisie.

## 2. Sécurité et isolation

- Garde du module sur le layout, chaque page et l'action (`tests/unit/modules.test.ts`).
- Lectures (`src/lib/pronos.ts`) sous RLS ET filtrées sur le CSE de la session (`tests/unit/lectures-cse.test.ts`) : le super-admin ne voit que le concours du CSE de l'adresse (test 08). Seuls les pronos de l'utilisateur sont lus.
- Une seule écriture, `enregistrerProno` → `pronos.save_prediction`, qui revérifie tout (verrouillage à l'horloge du serveur, règlement, exclusion). L'écran calcule « ouverte / close » avec les mêmes règles que `question_closed` (`src/lib/pronos-regles.ts`, testé seul) pour l'affichage seulement ; les valeurs sont contrôlées avant l'appel (score entier 0–99, nombre fini et borné, identifiants).

## 3. Correctif de base (migration 14)

En écrivant le jeu de démonstration, la suppression d'un CSE dont un concours a des participants échouait (défaut de la migration 10 : l'anonymisation des participants mettait en file de recalcul un concours en cours de suppression). Correctif : un concours n'est mis en file que s'il existe encore. Test de non-régression dans `61_pronos_points` (échoue sans le correctif).

## 4. Tests

- Unitaires `tests/unit/pronos.test.ts` : états de saisie (ouverte, close, reportée, affiche inconnue, « Qui se qualifie ? »), intitulés, drapeaux, résumés, « à faire », contrôle des valeurs envoyées.
- Navigateur `tests/e2e/10-pronos.spec.ts` : liste et « 3 à faire », saisie − / +, fenêtre « Je participe » (bouton inactif avant la case), prono gardé au rechargement, modification sans nouvelle fenêtre, oui/non obligatoire, questions closes, « 1 à faire » ensuite, contraste AA (liste, saisie, fenêtre), concours inconnu → introuvable. `07` et `08` mis à jour (nouvelle page, concours de demo-b jamais visible sur demo-a).
- Seed local : concours de démonstration sur demo-a et sur demo-b (équipes absentes des jeux pgTAP) ; deux comptages de `60_pronos` limités au jeu d'essai.
- pgTAP `63_pronos_demo_dev` : script de démonstration de hub-dev.
- En local : 891 contrôles pgTAP, 107 tests unitaires, 46 tests navigateur, lint et build verts.

## 5. Vérification manuelle (Lucas, sur hub-dev après fusion)

1. Coller dans le SQL Editor de hub-dev le script de la migration 14 (fourni après fusion), puis `supabase/tests/fixtures/pronos-demo-dev.psql` : un concours « Coupe d'essai » sur demo-a.
2. Sur `demo-a`, se connecter, tuile PRONOS : « À pronostiquer » liste 3 questions, « Coupe d'essai — 3 à faire ».
3. Ouvrir le concours, mettre 2 – 1 avec les boutons +, « Enregistrer » : la fenêtre « Je participe » montre le règlement ; cocher, « Je participe » : « Pronostic enregistré. ».
4. Recharger : 2 – 1 est gardé ; le changer, « Modifier mon prono » : pas de nouvelle fenêtre.
5. Retour à la liste : « 2 à faire ». Le match Belgique – Maroc est dans « Pronostics clos » avec « Score final : 2 – 1 ».

## 6. Suite

P4b : classement (cache `standings`), pronos des autres une fois révélés (jamais avant), historique de ses points ; puis écrans admin branchés sur les fonctions de P3.
