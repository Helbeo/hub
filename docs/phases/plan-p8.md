# Plan — P8 : mini-ligues gérées par l'admin du CSE

Statut : **codé, PR à relire.** Migration 17 (`20261217000017_pronos_ligues.sql`).

## 1. Données (migration 17)

- `pronos.leagues` : `id`, `org_id`, `contest_id`, `name` (1 à 60 caractères), `points_since` (dernière remise à zéro, null = jamais), `created_at`. FK composite `(contest_id, org_id)` vers le concours du CSE (suppression en cascade).
- `pronos.league_members` : `league_id`, `participant_id`, `contest_id`, `org_id`, `added_at`. FK composites vers la ligue `(id, contest_id, org_id)` et vers le participant du MÊME concours `(id, contest_id)` : la base refuse un membre d'un autre concours ou d'un autre CSE.
- Lecture (RLS, double verrou) : membres de la ligue (aide `pronos_private.is_league_member`, ajoutée à la liste fermée des aides RLS) et admins du CSE ; super-admin comme ailleurs. Aucune écriture directe.

## 2. Fonctions (admin du CSE seul, vérifié dedans)

`create_league`, `rename_league`, `add_league_members` (participants actifs du concours, déjà membres ignorés, 200 au plus), `remove_league_member`, `reset_league` (remise à zéro des points), `delete_league`. Chacune journalisée (`pronos_create_league`, `pronos_rename_league`, `pronos_add_league_members`, `pronos_remove_league_member`, `pronos_reset_league`, `pronos_delete_league`). Pas de nouvelle ligue dans un concours terminé ; 100 ligues au plus par concours.

`pronos.league_standings(ligue)` : classement d'une ligue visible par l'appelant. Points des pronostics déjà calculés par le moteur (P2), membres non exclus, et après une remise à zéro seulement les questions verrouillées depuis (coup d'envoi, ou date limite d'une question libre). Départage du concours : points, scores exacts, bons résultats, date d'inscription. Aucun nouveau calcul ni cache : 200 membres au plus.

Ces 7 fonctions sont des exceptions voulues à l'alerte advisor 0029 (security definer exécutable par `authenticated`), listées ici et contrôlées par `60_pronos.test.sql` et `62_pronos_admin.test.sql`.

## 3. Écrans

- Admin : `/pronos/admin/[concours]/ligues` (lien « Ligues » sur la page du concours) : créer une ligue, et pour chacune : période comptée, lien vers son classement, renommer, membres (retirer), ajouter des participants (cases à cocher, filtre par nom au-delà de 8), « Remettre les points à zéro » et « Supprimer la ligue » avec confirmation.
- Salarié : bloc « Mes ligues » sur la page du concours (ligues dont il est membre, jamais les autres, même pour un admin) ; `/pronos/[concours]/ligue/[ligue]` : classement de la ligue, période comptée. Ligue inconnue, d'un autre CSE ou dont on n'est pas membre → introuvable.
- Lectures filtrées sur le CSE de la session ; le classement n'est demandé qu'après avoir lu la ligue dans ce CSE (un super-admin verrait sinon celles des autres CSE).

## 4. Isolation et points de vigilance

- Un admin d'un autre CSE reçoit « introuvable » sur tout (concours, ligue). Un code d'entrée n'existe pas : aucune ligue ne se rejoint depuis l'extérieur.
- Une ligue n'expose rien de plus que le classement du concours, déjà visible de tout le CSE ; seule la composition des ligues est réservée aux membres et aux admins.
- RGPD : la liste des membres d'une ligue est une donnée de plus (nom dans un groupe choisi par l'admin) ; à mentionner dans le règlement si les ligues servent à des lots. Éviter des noms de ligue qui révèlent une information sensible (santé, syndicat…). À valider juridiquement avec le reste du règlement.
- Lots par ligue : même régime que les lots du concours (jeu gratuit, sans obligation d'achat, règlement).

## 5. Tests

- pgTAP `65_pronos_ligues.test.sql` (62 contrôles) : refus (visiteur, salarié, admin d'un autre CSE, super-admin), nom, ajout (doublon, exclu, autre concours, autre CSE), visibilité (membre, non-membre, autre CSE, module suspendu), classement et remise à zéro, exclu masqué, FK composites, limite de 200, suppression en cascade, journal.
- Unitaires `pronos-ligues.test.ts` : nom, cases cochées, participants ajoutables, période comptée.
- Navigateur `13-pronos-ligues.spec.ts` : création, ajout des membres, classement, « Mes ligues », membre hors ligue → introuvable, remise à zéro, retrait, suppression ; salarié sans accès à la gestion.
- En local : 1 141 contrôles pgTAP, 154 tests unitaires, 55 tests navigateur, lint et build verts.

## 6. Vérification manuelle (Lucas, sur hub-dev après fusion)

0. Colle `migration-17-hub-dev.sql` (fichiers du projet) dans le SQL Editor de hub-dev, puis Run. Je vérifie ensuite en lecture.
1. Sur `demo-a`, il faut au moins deux participants dans un concours ouvert (par exemple la « Coupe d'essai ») : fais un pronostic avec ton compte admin et avec un compte membre.
2. En admin : PRONOS → « Gérer les concours » → le concours → « Ligues ». Crée « Service compta », déplie-la, coche les deux participants, « Ajouter à la ligue ».
3. « Voir le classement de la ligue » : les deux membres, avec les points du concours.
4. Avec le compte membre : la page du concours montre « Mes ligues » → « Service compta ». Avec un troisième compte (pas dans la ligue) : pas de bloc « Mes ligues », et l'adresse de la ligue donne « Page introuvable ».
5. En admin : « Remettre les points à zéro » → la ligue affiche « Points remis à zéro le … » et repart à 0 point (le classement du concours ne bouge pas). Les points reviennent au fil des questions qui se verrouillent ensuite.
6. Retire un membre, puis « Supprimer la ligue ».

## 7. Suite

Classement par service (champ « service » du socle), rappels avant clôture (notifications du socle), API sportive.
