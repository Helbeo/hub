# Scores PRONOS : chez l'admin de chaque client

## Demande (Lucas, 22/12/2026)
La saisie des scores doit être dans la console des admins de CSE ou d'entreprise, pas dans celle du super-admin : « c'est l'admin de chaque client qui gère les scores pour les pronos publiés dans son espace ». Remplace le choix du 21/12/2026 (plan-superadmin-separe.md).

## Constat avant
- L'admin d'un client pouvait déjà saisir le score d'un match pour son concours (P7, migration 16), mais au fond de la page « Questions » de chaque concours.
- La console du super-admin écrivait un score commun, valable chez tous les clients par défaut.

## Ce qui est fait (sans migration)
- **Espace client** : page `/pronos/admin/scores` (menu « Scores », bouton sur la liste des concours avec le nombre de scores en attente). Concours ouverts du CSE, matchs commencés : ceux du catalogue et ceux ajoutés par le CSE, à saisir d'abord.
- **Console** : l'écran PRONOS est supprimé (second message de Lucas, 22/12/2026 : « on peut supprimer côté superadmin les pronos »).
- Textes : « score de l'Éditeur » devient « score proposé par le catalogue ».

## Isolation et Kollex
- `pronos.set_match_score` écrit sur la question du concours de l'appelant : ni le catalogue ni un autre CSE ne changent (`64_pronos_scores_cse.test.sql`). Aucun droit ni aucune fonction nouvelle.
- Un score déjà présent au catalogue reste proposé par défaut ; le client peut le corriger.
- `pronos.set_match_result` existe toujours en base, réservée au super-admin : plus aucun écran ne l'appelle (comme `set_match_kickoff` et `set_match_teams`).
- Aucun impact sur la migration de Kollex.

## À savoir
- Un match sans score au catalogue ne rapporte de points, et ses pronos ne sont révélés aux collègues, qu'une fois le score saisi par l'admin du client.
- Le catalogue commun (dates, équipes) n'a plus d'écran : il s'alimente par migration ou script, plus tard par l'API sportive. Match déplacé ou affiche d'une phase finale connue : l'admin du client annule la rencontre dans son concours et l'ajoute avec « Ajouter un match » (les pronos déjà faits dessus et le coefficient de phase sont perdus).
- Chaque client saisit donc ses scores : deux clients sur la même compétition le font chacun de leur côté.

## Procédure de test
1. Espace client, compte admin : PRONOS → « Gérer les concours » → « Scores ». Ouvrir un match commencé, saisir un score, enregistrer.
2. Dans la minute, le classement du concours change. Dans un autre client, rien ne bouge.
3. Console super-admin : le menu ne montre que « Clients » et « Nouveau client ».
