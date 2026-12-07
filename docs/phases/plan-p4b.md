# Plan — P4b : classement, pronos des autres une fois révélés, historique

Statut : **fusionné (PR 11, 07/12/2026).**

Aucune migration : le classement en cache (`pronos.standings`, P2) et la révélation (`pronos_private.question_revealed`, P1, appliquée par la RLS de `pronos.predictions`) existent déjà. P4b n'ajoute que des écrans et des lectures.

## 1. Écrans

- **`/pronos`** : à côté de chaque concours, mon rang et mes points quand je suis classé (« · 1er, 3 pts »).
- **`/pronos/[concours]`** : bloc « Classement » (les 5 premiers, plus ma ligne si je suis plus loin, nombre de participants, heure du dernier recalcul), boutons « Classement complet » et « Mes points ». Sous chaque question close et révélée : « Voir les pronos des autres ».
- **`/pronos/[concours]/classement`** : classement complet (rang, nom, points ; scores exacts et bons résultats à partir du format tablette), rappel du départage (points, scores exacts, bons résultats, date d'inscription). Chaque nom mène à la fiche du participant.
- **`/pronos/[concours]/question/[question]`** : une fois la question révélée, répartition des réponses (barres) et liste nom → prono → points (meilleurs points d'abord), bonne réponse d'une question libre résolue. Avant : « Les pronos des autres seront visibles au coup d'envoi. », et rien d'autre.
- **`/pronos/[concours]/participant/[participant]`** : rang, points, scores exacts ; historique des pronos révélés, du plus récent au plus ancien, avec « +3 pts » et le total cumulé. Titre « Mes points » pour sa propre fiche.
- Introuvable : concours, question ou participant inconnus, d'un autre CSE ou mal formés ; question annulée ; fiche d'un exclu ou d'un ancien membre (sauf la sienne).

## 2. Sécurité et isolation

- Garde du module sur chaque nouvelle page (`tests/unit/modules.test.ts`). Lectures filtrées sur le CSE de la session (`tests/unit/lectures-cse.test.ts`), en plus de la RLS.
- Pronos des autres : la RLS de `pronos.predictions` ne renvoie leur contenu qu'une fois la question révélée. L'écran applique la même règle (`revelee`, testée contre les cas de `question_revealed`) pour ne rien demander avant.
- Noms : `platform.memberships.display_name` du CSE (déjà lisible par ses membres). PostgREST ne relie pas deux schémas : les noms sont lus à part, par paquets de 100 comptes.
- Exclus et anciens membres sont retirés de la liste des pronos révélés et du classement (le moteur P2 ne les classe pas).

## 3. Tests

- Unitaires `tests/unit/pronos.test.ts` : révélation (match à venir, coup d'envoi passé mais match « prevu », en cours, terminé, reporté, révélation figée, résolue, question libre), répartition, historique (ordre, cumul, questions à venir et annulées exclues), bonne réponse, noms et rangs.
- Navigateur `tests/e2e/10-pronos.spec.ts` (admin de demo-a) : rang sur la liste, extrait du classement, pronos révélés nominatifs avec répartition, page d'un match à venir vide, classement complet, fiche d'un autre participant, « Mes points », introuvables, contraste AA.
- Seed local : admin (2-1 sur le match terminé, 0-0 sur un match à venir) et super-admin (1-0) de demo-a participent ; points et classement calculés par le moteur.

## 4. Vérification manuelle (Lucas, sur hub-dev après fusion)

Rien à coller dans le SQL Editor : pas de migration.

1. Sur `demo-a`, ouvrir la « Coupe d'essai » où tu as déjà pronostiqué (P4a). Le bloc « Classement » te montre (1er, 0 pt) une minute au plus après ton premier prono ; « · 1er, 0 pt » apparaît aussi sur la liste des concours.
2. « Mes points » : la fiche s'ouvre, historique vide (« Aucun prono révélé pour le moment »), car tes pronos portent sur des matchs à venir.
3. Belgique – Maroc (match terminé) : « Voir les pronos des autres » mène à « Personne n'a pronostiqué cette question ».
4. Pour voir les pronos d'un collègue : un second compte de demo-a pronostique le même match à venir ; avant le coup d'envoi, son prono n'apparaît nulle part ; après, il est sur la page du match et sur sa fiche.

## 5. Suite

Écrans admin branchés sur les fonctions de P3 ; classement par service ou agence (décision total ou moyenne) ; rappels avant clôture (notifications du socle).
