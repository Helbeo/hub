# Demande — P6 : écran Éditeur des scores (07/12/2026)

> Choix de Lucas après la fusion de P5b (PR 13) : « Écran Éditeur des scores », parmi les trois suites proposées (les deux autres, classement par service et rappels, attendent des briques du socle : champ « service », notifications).

Un écran pour saisir les résultats des matchs du catalogue (commun à tous les CSE), à la place du script `simuler-score-hub-dev.sql`, en attendant l'API sportive (qui l'alimentera ; l'écran restera la correction manuelle de secours).

## Recommandations validées par Lucas (07/12/2026, carte de décision)

1. **Emplacement : `/pronos/editeur`**, sur le sous-domaine de n'importe quel CSE où le module est actif, réservé aux super-admins (pas aux admins des CSE). Liens depuis /pronos et /pronos/admin pour eux. Le domaine racine reste introuvable.
2. **Sur un match du catalogue** : score à la fin du temps réglementaire et statut (prévu, en cours, terminé, reporté, annulé) ; affiche des phases finales ; coup d'envoi déplaçable tant qu'il n'est pas passé. Correction possible après coup (recalcul, journal). Création de compétitions, d'équipes ou de matchs hors P6 (scripts SQL, puis import de l'API sportive).
3. **Garde-fous** : coup d'envoi passé = pronos verrouillés pour toujours, même si le match est reporté ; une équipe déjà connue ne change plus dès qu'un prono existe sur le match, dans n'importe quel CSE.

Travail sur une branche, PR relue par Lucas avant fusion. Migration 15 à coller sur hub-dev après la fusion.
