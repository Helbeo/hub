# Demande — P3 : fonctions admin du concours (06/12/2026)

> Demande de Lucas, transmise par la session de coordination après la fusion de P2 et son passage sur hub-dev.

Coder les fonctions admin de PRONOS prévues en P1 (`plan-p1.md`, section « Suite ») : concours depuis le catalogue, barème, règlement, questions libres dont « Qui se qualifie ? », résolution, annulation, exclusion. Contrainte héritée de P2 (`plan-p2.md`, 2 bis) : une question déjà révélée ne se modifie plus.

Choix validés par Lucas le 06/12/2026 (« ok » sur les trois recommandations) :

1. Barème (points, coefficients, option 1-1) figé dès l'ouverture du concours, modifiable en brouillon seulement.
2. À la création d'un concours sur une compétition, toutes les rencontres sont ajoutées automatiquement ; l'admin retire celles qu'il ne veut pas, un bouton ajoute ensuite celles arrivées au catalogue.
3. Un participant exclu peut être réintégré et retrouve ses points.

Travail sur une branche, PR relue par Lucas avant fusion. Rien sur hub-dev avant fusion.
