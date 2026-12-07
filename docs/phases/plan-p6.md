# Plan — P6 : écran Éditeur des scores

Statut : **fusionné (PR 14, 07/12/2026), migration 15 passée sur hub-dev le 07/12.** Migration 15 (`20261215000015_pronos_editeur.sql`).

## 1. Base (migration 15)

Trois fonctions dans `pronos`, appelables par un compte connecté qui doit être super-admin (`platform_private.is_platform_admin()`, vérifié dedans ; sinon « Action réservée à l'Éditeur. »). Exceptions voulues à l'alerte advisor 0029, listées ici nommément et contrôlées par `60_pronos.test.sql`, `62_pronos_admin.test.sql` et `63_pronos_editeur.test.sql` :

| Fonction | Rôle et règles |
|---|---|
| `set_match_result(match, statut, domicile, exterieur)` | Statut et score du temps réglementaire. Score des deux côtés ou d'aucun ; obligatoire pour « terminé », interdit pour « prévu », « reporté », « annulé ». « En cours » ou « terminé » seulement après le coup d'envoi et avec une affiche complète (terminer plus tôt révélerait les pronos avant l'heure). Correction libre ensuite. |
| `set_match_kickoff(match, date)` | Nouveau coup d'envoi, dans le futur, seulement si l'ancien n'est pas passé et que le match est prévu ou reporté (un reporté redevient prévu). Coup d'envoi passé : date figée, pronos verrouillés pour toujours. |
| `set_match_teams(match, domicile, exterieur)` | Affiche d'un match à venir (équipes du même sport, différentes, ou « à déterminer »). Une équipe déjà connue ne change plus dès qu'un prono existe sur le match (tout CSE) ou qu'une « Qui se qualifie ? » porte sur lui (ses réponses sont les noms des équipes) ; compléter un côté inconnu reste possible. |

Aides internes `pronos_private.editor_check()` et `editor_match(uuid)` : jamais appelables par l'API.

Ce qui suit seul (triggers de P2 et P3) : mise en file de recalcul des concours de tous les CSE qui ont ce match, révélation figée avant tout changement, clôture des « Qui se qualifie ? » qui suit le coup d'envoi. Journal : `platform.audit_log` sans CSE (action plateforme), actions `pronos_set_match_result`, `pronos_set_match_kickoff`, `pronos_set_match_teams`, avec l'état d'avant.

## 2. Écrans (`/pronos/editeur`, thème clair de l'administration)

- **`/pronos/editeur`** : toutes les compétitions du catalogue, avec le nombre de matchs « à saisir » (coup d'envoi passé, prévus ou en cours).
- **`/pronos/editeur/[compétition]`** : les matchs par coup d'envoi (affiche, phase, date, statut, score) ; ceux à saisir sont encadrés et leur formulaire ouvert. Par match : « Résultat et statut » ; « Coup d'envoi » et « Affiche » tant que le coup d'envoi n'est pas passé.
- Liens « Saisir les scores (Éditeur) » sur /pronos et /pronos/admin, pour les super-admins seulement.
- Formulaires sans perte de saisie en cas de refus (comme P5b).

## 3. Sécurité et isolation

- Garde du module, puis statut de super-admin du compte, sur le layout, chaque page et chaque action ; sinon « introuvable ». La base revérifie tout.
- Lectures : le catalogue n'a pas d'`org_id` (commun à tous les CSE) ; exceptions nommées dans `tests/unit/lectures-cse.test.ts` (`pronos-editeur.ts` : `platform_admins` lu par `user_id`, `competitions`, `matches`, `teams`).
- Aucun contenu de prono n'est lu ni affiché par l'Éditeur.

## 4. Tests

- pgTAP `63_pronos_editeur.test.sql` (42 contrôles) : refus (visiteur, membre, admin du CSE), règles du résultat, recalcul en file dans les deux CSE, correction (points recalculés, ancien score au journal), reporté après le coup d'envoi (pronos toujours révélés, saisie fermée), coup d'envoi (passé figé, futur obligatoire, reporté → prévu, annulé refusé, « Qui se qualifie ? » suit), affiche (compléter, corriger, figée par un prono d'un autre CSE ou une « Qui se qualifie ? », autre sport refusé), journal.
- Unitaires `tests/unit/pronos-editeur.test.ts` : formulaires (résultat, coup d'envoi à l'heure de Paris, affiche) et actions proposées selon l'état du match.
- Navigateur `tests/e2e/12-pronos-editeur.spec.ts` : refus pour un membre et un admin du CSE (ni lien ni écran) ; super-admin : correction d'un score (refus sans perte de saisie), terminer un match à venir refusé, coup d'envoi déplacé et remis, affiche de la finale complétée puis remise ; contraste AA.
- En local : 1 052 contrôles pgTAP, 142 tests unitaires, 53 tests navigateur, lint et build verts.

## 5. Vérification manuelle (Lucas, sur hub-dev après fusion)

0. Colle `migration-15-hub-dev.sql` (fichiers du projet) dans le SQL Editor de hub-dev, puis Run. Je vérifie ensuite en lecture.
1. Sur `demo-a`, connecté avec ton compte super-admin : /pronos affiche « Saisir les scores (Éditeur) ». Avec un compte simple membre ou admin du CSE : pas de lien, et /pronos/editeur est introuvable.
2. « Saisir les scores » → « Coupe d'essai » : les matchs de la compétition, avec leur statut.
3. Sur un match à venir, « Résultat et statut » → « Terminé », un score → refus (« Le coup d'envoi n'est pas passé… »). « Coup d'envoi » : mets-le dans 2 minutes, attends.
4. Une fois l'heure passée, le match est encadré « à saisir » : « Terminé », score au choix, « Enregistrer le résultat ». Dans la minute, côté /pronos, les pronos sont révélés et les points arrivent au classement.
5. Corrige le score : les points suivent.

Le script `simuler-score-hub-dev.sql` n'est plus nécessaire.

## 6. Suite

Classement par service (champ « service » du socle à créer, puis décision total ou moyenne) ; rappels avant clôture (notifications du socle) ; import de l'API sportive (choix de l'API et du budget à prendre).
