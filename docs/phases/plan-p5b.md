# Plan — P5b : questions, bonnes réponses et exclusion d'un participant

Statut : **fusionné (PR 13, 07/12/2026).** Aucune migration : les fonctions de P3 font tout.

## 1. Écrans

- **Page du concours** (`/pronos/admin/[concours]`) : la liste des questions laisse place à un résumé (questions actives, annulées, en attente de la bonne réponse, participants) et deux liens : « Gérer les questions », « Participants ».
- **`/pronos/admin/[concours]/questions`** :
  - En tête, le nombre de questions qui attendent leur bonne réponse.
  - Chaque question : nature, clôture, points (ou « barème du concours » pour un match), nombre de pronos (jamais leur contenu avant le coup d'envoi), état (Ouverte, Verrouillée, Résolue, Annulée).
  - Actions selon l'état, calculées par `actionsQuestion` puis revérifiées par la base :
    - **Modifier** (question libre, ouverte, aucun prono révélé) : intitulé, clôture (sauf « Qui se qualifie ? », qui clôt au coup d'envoi de son match), points.
    - **Bonne réponse** (question libre clôturée) : Oui/Non, choix dans la liste, nombre ou score ; corrigeable ensuite. Les points sont recalculés dans la minute (file de recalcul de P2).
    - **Annuler** (avec confirmation) : la question ne compte plus pour personne. En brouillon, « Rétablir » ; une fois le concours ouvert, c'est définitif (dit dans la confirmation).
    - **Supprimer** (avec confirmation) : question libre sans aucun prono.
    - Concours terminé : plus aucune action.
  - **Ajouter une question** : type, intitulé, réponses proposées (choix : une par ligne, 2 à 50, sans doublon), clôture facultative (heure de Paris, par défaut celle du concours), points (3 par défaut).
  - **« Qui se qualifie ? »** : liste des matchs à élimination directe à venir dont les deux équipes sont connues et qui n'ont pas déjà la question.
  - **Ajouter les nouveaux matchs** (concours sur une compétition) : ajoute les matchs apparus au catalogue depuis la création.
- **`/pronos/admin/[concours]/participants`** : nom, date d'inscription, rang et points ; « Exclure » (avec confirmation : il disparaît du classement, ses pronos sont gardés) ou « Réintégrer » (il retrouve ses points au prochain recalcul).
- Un formulaire refusé garde la saisie de l'admin (P5a compris) ; seuls les formulaires d'ajout se vident, après succès.

## 2. Sécurité et isolation

- Garde du module puis rôle admin du CSE sur chaque page et chaque action ; identifiant inconnu ou d'un autre CSE → introuvable. Les fonctions de P3 revérifient tout (admin du CSE de l'appelant, états, dates) et journalisent.
- Les actions relisent la question en base (type, match lié) : le formulaire ne décide ni du type de bonne réponse, ni si la clôture est modifiable.
- Nombre de pronos par question : fonction `question_prediction_counts` (P3), qui ne renvoie que des nombres.
- Lectures filtrées sur le CSE (contrôle `tests/unit/lectures-cse.test.ts`, sans nouvelle exception).

## 3. Tests

- Unitaires `tests/unit/pronos-admin.test.ts` : réponses proposées (doublons, bornes), paramètres d'ajout, de modification et de bonne réponse (oui/non, choix, nombre, score), « Qui se qualifie ? », actions permises selon l'état (révélée, pronos, brouillon/ouvert/terminé, clôture passée).
- Seed local : une question oui/non déjà clôturée sur demo-a, sans prono, pour le parcours navigateur.
- Navigateur `tests/e2e/11-pronos-admin.spec.ts` : bonne réponse saisie puis affichée et corrigeable ; aucun match proposé pour « Qui se qualifie ? » ; aucun nouveau match ; question à choix refusée (doublon) sans perte de saisie, puis ajoutée, modifiée et supprimée ; question annulée sans « Rétablir » (concours ouvert) ; participant exclu puis réintégré ; refus pour les membres ; contraste AA.
- En local : 1 002 contrôles pgTAP, 138 tests unitaires, 51 tests navigateur, lint et build verts.

## 4. Vérification manuelle (Lucas, sur hub-dev après fusion)

Rien à coller pour P5b (pas de migration).

1. Sur `demo-a`, connecté avec ton compte admin : /pronos/admin → la « Coupe d'essai » → « Gérer les questions ».
2. Ajoute une question « Oui ou non », intitulé au choix, 3 points : elle apparaît, « 0 prono ». Ouvre « Modifier », change l'intitulé, enregistre.
3. Ajoute une question « Choix » avec deux fois la même réponse : refus, ta saisie reste ; corrige et ajoute.
4. Supprime la question à choix (confirmation) ; annule la question oui/non : la confirmation dit qu'elle ne pourra pas être rétablie (concours ouvert).
5. Avec un compte membre : les questions ajoutées et annulées apparaissent ou disparaissent dans le concours.
6. « Participants » : exclus un participant (confirmation), il porte la mention « exclu » et sort du classement ; réintègre-le.
7. Bonne réponse : une question libre doit d'abord être clôturée. Crée-en une avec une clôture dans 2 minutes, attends, puis saisis la bonne réponse ; les points arrivent dans le classement dans la minute.

## 5. Suite

Écran Éditeur des scores (catalogue commun), classement par service (décision à prendre : total ou moyenne), rappels avant clôture.
