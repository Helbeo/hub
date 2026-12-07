# Demande — P5a : écrans admin du concours (07/12/2026)

> Demande de Lucas (« go »), transmise par la session de coordination après la fusion de P4b (PR 11).

Brancher des écrans sur les fonctions admin de P3, pour qu'un admin du CSE gère ses concours sans SQL.

## Recommandations soumises à Lucas (07/12/2026, en attente de son « ok » ; travail commencé sur cette base)

1. **Emplacement : `/pronos/admin`, dans le module.** Réservé aux admins du CSE, thème clair de l'administration. Liens « Gérer les concours » sur /pronos (admins seulement) et « Concours PRONOS » dans le menu de /admin. Le futur rôle « animateur » (socle) s'y branchera sans rien déplacer. Alternative écartée : `/admin/pronos`, qui mélangerait module et socle.
2. **Découpage.** P5a (cette tâche) : liste des concours (brouillons compris), création depuis une compétition, réglages (titre, dates, barème en brouillon), règlement, ouverture et fin. P5b : questions libres, « Qui se qualifie ? », modification, annulation, ajout des nouveaux matchs, bonnes réponses, exclusion d'un participant.
3. **Scores des matchs hors P5** : catalogue commun, saisi par l'Éditeur (écran super-admin à part, avec l'API sportive). D'ici là, script de simulation pour hub-dev.

Travail sur une branche, PR relue par Lucas avant fusion. Rien sur hub-dev avant fusion.
