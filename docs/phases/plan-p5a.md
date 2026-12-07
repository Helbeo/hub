# Plan — P5a : écrans admin du concours (concours, réglages, règlement, ouverture)

Statut : **fusionné (PR 12, 07/12/2026).** Aucune migration : les fonctions de P3 font tout.

## 1. Écrans (`/pronos/admin`, thème clair de l'administration)

- **Organisation du module** : `(modules)/pronos/layout.tsx` ne fait plus que la garde ; les écrans salarié passent dans le groupe `(salarie)` (cadre sombre, URL inchangées) ; `admin/` a son cadre clair. Le cadre de /admin est partagé (`components/admin/cadre-admin.tsx`).
- **`/pronos/admin`** : tous les concours du CSE, brouillons compris, avec statut (Brouillon, Ouvert, Terminé) ; « Nouveau concours ».
- **`/pronos/admin/nouveau`** : sur une compétition du catalogue (tous ses matchs deviennent des questions) ou questions libres ; titre ; clôture (heure de Paris ; par défaut la fin de la compétition). Créé en brouillon (`create_contest`), puis page du concours.
- **`/pronos/admin/[concours]`** :
  - **Statut** : en brouillon, conditions d'ouverture cochées (règlement publié, au moins une question) et « Ouvrir le concours » ; ouvert, « Terminer le concours » ; chaque fois une confirmation (`set_contest_status`), le refus de la base s'affiche dans la fenêtre.
  - **Réglages** : titre, clôture, résultats définitifs ; barème (score exact, bon résultat, bon écart, coefficient par phase de 1 à 10, prono 1-1 par défaut) modifiable en brouillon seulement, figé et grisé ensuite (`update_contest`).
  - **Règlement** : modèle pré-rempli (concours gratuit, sans mise, départage, visibilité des pronos, lots « précisés par le CSE ») à adapter et faire relire ; chaque publication crée une version que les participants acceptent à leur prochain prono (`publish_rules`).
  - **Questions** : liste en lecture (leur gestion : P5b).
  - Concours terminé : plus de réglages ni de règlement.
- Liens : « Gérer les concours » sur /pronos pour un admin ; « Concours PRONOS » dans le menu de /admin si le module est actif.

## 2. Sécurité et isolation

- Garde du module puis rôle admin du CSE sur le layout, chaque page et chaque action (`exigerAdminPronos`, `estAdminPronos`) ; membre, CSE sans le module, identifiant inconnu ou d'un autre CSE → introuvable. Les fonctions de P3 revérifient tout (admin du CSE de l'appelant, barème figé, dates) et journalisent.
- L'action des réglages relit le statut et les phases en base : le formulaire ne décide pas si le barème est modifiable.
- Lectures filtrées sur le CSE ; une seule exception nommée dans `tests/unit/lectures-cse.test.ts` : le catalogue des compétitions (commun à tous les CSE, sans `org_id`).
- Dates saisies à l'heure de Paris, converties en instant (hiver et été testés).

## 3. Tests

- Unitaires `tests/unit/pronos-admin.test.ts` : heures de Paris (aller-retour, changements d'heure, dates invalides), création (type, titre, compétition, clôture), réglages (barème complet en brouillon, jamais envoyé une fois ouvert, bornes), règlement (longueur, modèle sans vocabulaire de pari).
- Navigateur `tests/e2e/11-pronos-admin.spec.ts` : création sur la compétition de démonstration (4 matchs), brouillon invisible des membres, barème réglé, ouverture refusée sans règlement (message de la base), publication du modèle, ouverture (barème figé, titre encore modifiable), vu par un membre avec le nouveau barème, fin du concours ; refus (membre, CSE sans PRONOS, identifiants inconnus) ; lien depuis /admin ; contraste AA.
- En local : 1 002 contrôles pgTAP, 132 tests unitaires, 50 tests navigateur, lint et build verts.

## 4. Vérification manuelle (Lucas, sur hub-dev après fusion)

Rien à coller pour P5a (pas de migration).

1. Sur `demo-a`, connecté avec ton compte admin : /pronos affiche « Gérer les concours » ; /admin a « Concours PRONOS » dans son menu.
2. « Nouveau concours », sur la « Coupe d'essai », titre au choix, « Créer le brouillon » : 4 questions, statut Brouillon.
3. « Ouvrir le concours » : refusé (« Publiez le règlement avant d'ouvrir le concours. »). Mets le score exact à 5, enregistre ; publie le règlement proposé ; ouvre : le barème est grisé.
4. Avec un compte membre (ou en navigation privée) : le concours apparaît dans /pronos avec « Score exact : 5 pts » ; /pronos/admin est introuvable.
5. Facultatif, pour voir les pronos se révéler (P4b) : `simuler-score-hub-dev.sql` (fichiers du projet) termine un match de la Coupe d'essai avec le score choisi.

## 5. Suite

P5b : questions (libres, « Qui se qualifie ? », modification, annulation, nouveaux matchs, bonnes réponses) et exclusion d'un participant. Puis écran Éditeur des scores, classement par service, rappels.
