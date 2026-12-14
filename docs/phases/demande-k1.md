# Demande — K1 : schéma du module Kollex dans le HUB (13/12/2026)

> Demande de Lucas, transmise par la session de coordination du projet TCG CSE, enregistrée telle quelle.

« Je veux intégrer Kollex au HUB, il faut que ce soit parfaitement intégré, sur une seule base de données que je puisse supprimer kollex-dev de supabase à la fin. Il faut que kollex soit une brique du hub comme les autres briques. »

Plan d'ensemble validé le 13/12/2026 (étapes K0 à K9) : https://claude.ai/artifact/9t2N545tsaWBhJt5YHgVd8

Décisions de Lucas du 13/12/2026 :
- `kollex.fr` abandonné : Kollex sera servi sur `<cse>.<domaine du HUB>/kollex` ; kollex.fr reste ouvert jusqu'à l'étape K8.
- Seul le catalogue (cartes publiées et images) est repris de kollek-dev ; les joueurs de démo ne le sont pas. Antoine ne publie pas de cartes pendant la migration.
- L'admin du CSE joue à Kollex comme les autres salariés (fin de la règle « un admin ne joue pas »).
- Pas d'admin propre à Kollex : l'admin du CSE le gère.
- Nom « Kollex » pour le moment.
- DA « Écrin clair » validée sur maquettes (appliquée en K4).

K1 = le schéma de la base (tables, contraintes, droits, RLS, données de référence, buckets). Les fonctions du jeu sont réécrites en K2.
