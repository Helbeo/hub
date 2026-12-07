# Plan — P7 : concours des CSE (matchs perso, concours internes, scores)

Statut : **fusionné (PR 16) et appliqué sur hub-dev le 07/12/2026.** Migration 16 (`20261216000016_pronos_scores_cse.sql`).

## 1. Matchs du CSE (sans migration)

- Page Questions d'un concours : « Ajouter un match » (équipe à domicile, équipe à l'extérieur, coup d'envoi à l'heure de Paris). Crée une question de score libre « Équipe A – Équipe B » (`add_question`, P3), verrouillée au coup d'envoi, comptée avec le barème du concours (score exact, bon résultat, écart).
- Noms : 1 à 60 caractères, différents, sans tiret long. Le formulaire se vide après l'ajout, pour enchaîner les matchs.
- Les membres pronostiquent avec les noms des équipes (compteurs « Compta : un but de plus ») ; l'admin saisit le score final après le coup d'envoi (bonne réponse, P5b), avec les mêmes noms.
- Fonctionne dans tout concours (sur une compétition ou libre).

## 2. Concours internes, sur n'importe quel sujet (sans migration)

- « Questions libres » présenté comme « Concours interne, sur n'importe quel sujet : vos propres questions et vos propres matchs ».
- Modèle de règlement adapté quand le concours n'a pas de compétition : réponses (et non pronostics de match), clôture de la question, départage exact (scores exacts des matchs, puis bons résultats, puis date d'inscription, comme le moteur), visibilité nominative des réponses après la clôture. Les deux modèles précisent que la participation est libre et sans lien avec l'évaluation ni la rémunération.

## 3. Score d'un match du catalogue pour le concours du CSE (migration 16)

- `pronos.set_match_score(question, domicile, exterieur)` : admin du CSE de la question (PRONOS actif, concours pas terminé), question de match du catalogue, pas annulée, après le coup d'envoi. Pose le score du CSE sur la question (`answer_home`, `answer_away`, statut « resolue »). `null, null` : retour au score de l'Éditeur. Journal `pronos_set_match_score` (avec l'ancien score). Exception voulue à l'alerte advisor 0029, listée ici et contrôlée par `60_pronos.test.sql` et `62_pronos_admin.test.sql`.
- Moteur (P2, `recompute_contest` remplacé à l'identique sauf ce point) : le score du CSE prime ; sinon celui du match terminé au catalogue.
- Isolation totale : la question appartient au concours du CSE ; le catalogue n'est jamais modifié ; un autre CSE garde le score de l'Éditeur (ou le sien). Un admin d'un autre CSE reçoit « introuvable ».
- Écran : sur chaque match commencé, « Score du match pour votre concours » (prérempli avec le score en vigueur, source indiquée : Éditeur ou votre CSE), « Revenir au score de l'Éditeur » ; bandeau « N matchs attendent leur score » quand ni le CSE ni l'Éditeur n'en ont saisi. Côté membres, « Score final » affiche le score du concours.
- Révélation : saisir un score révèle les pronos de ce match dans ce concours (comme un match terminé).

## 4. Points à faire valider (juridique)

- **Lots** : jeu-concours gratuit et sans obligation d'achat ; lots décrits dans le règlement ; vérifier le traitement fiscal et social des lots offerts par un CSE selon leur valeur.
- **Sujets des concours internes** : pas de question visant nommément un collègue, sa santé, sa vie privée ou ses opinions (harcèlement, discrimination) ; pas d'informations confidentielles de l'entreprise (résultats financiers avant publication…). À rappeler aux admins (aide à l'écran ou charte d'usage).
- **Participation** : libre, sans lien avec l'évaluation ni la rémunération (dans les modèles de règlement).
- **Données personnelles** : noms et réponses visibles des autres participants après la clôture ; à annoncer dans le règlement (modèles) et dans la politique de confidentialité du CSE.

## 5. Tests

- pgTAP `64_pronos_scores_cse.test.sql` (27 contrôles) : refus (visiteur, membre, admin d'un autre CSE, super-admin sans CSE), règles (avant le coup d'envoi, question libre, score incomplet ou hors bornes, question annulée), priorité du score du CSE, isolation (l'autre CSE garde le score de l'Éditeur, catalogue intact), score de l'Éditeur saisi ensuite sans effet sur le CSE qui a le sien, retour au score de l'Éditeur, journal. Listes fermées des fonctions mises à jour (60, 62).
- Unitaires : match du CSE (noms, date, intitulé), noms d'équipes repris de l'intitulé, modèle de règlement interne, score du CSE (conditions, paramètres, score officiel).
- Navigateur (`11-pronos-admin.spec.ts`) : match du CSE refusé puis ajouté, vu par les membres avec les noms des équipes, supprimé ; score d'un match du catalogue corrigé pour le concours, vu par les membres, puis retour au score de l'Éditeur.
- En local : 1 079 contrôles pgTAP, 144 tests unitaires, 53 tests navigateur, lint et build verts.

## 6. Vérification manuelle (Lucas, sur hub-dev après fusion)

0. Colle `migration-16-hub-dev.sql` (fichiers du projet) dans le SQL Editor de hub-dev, puis Run. Je vérifie ensuite en lecture.
1. Sur `demo-a`, en admin : « Nouveau concours » → « Questions libres » (concours interne), titre « Quiz de Noël », clôture dans un mois. Publie le règlement proposé : il parle de réponses et de clôture, pas de matchs.
2. « Gérer les questions » → « Ajouter un match » : « Compta » contre « Informatique », coup d'envoi dans 3 minutes. Ajoute aussi une question oui/non. Ouvre le concours.
3. Avec un compte membre : le match apparaît avec les compteurs « Compta » et « Informatique » ; pronostique-le.
4. Après le coup d'envoi, en admin : « Bonne réponse » du match (2 – 1, par exemple). Dans la minute, le membre voit ses points.
5. Sur la « Coupe d'essai » (s'il n'y a pas de match commencé, avance le coup d'envoi d'un match à dans 2 minutes avec l'écran Éditeur) : un match commencé affiche « Score du match pour votre concours ». Saisis un score : il compte pour ton concours seulement. « Revenir au score de l'Éditeur » le retire.

## 7. Suite

Classement par service (champ « service » du socle), rappels avant clôture (notifications du socle), API sportive (choix et budget).
