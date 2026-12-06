# Demande — P4b : classement, pronos des autres, historique (06/12/2026)

> Demande de Lucas, transmise par la session de coordination après la fusion de P4a (PR 6) et son passage sur hub-dev.

Enchaîner sur P4b, seconde moitié des écrans salarié (`demande-p4a.md`) : classement, pronostics des autres une fois révélés, historique de ses points.

## Décisions de Lucas (06/12/2026, « ok » sur les trois recommandations)

1. **Classement individuel seulement.** Le classement par service ou agence (champ `entity_id` du socle) est une tâche à part : il demande de choisir entre le total des points (favorise les gros services) et la moyenne par participant.
2. **Pronos des autres nominatifs**, une fois la question révélée : répartition des réponses, puis la liste nom → prono → points. Exclus et anciens membres (anonymisés) n'y figurent pas.
3. **Historique = fiche par participant** : ses pronos révélés, les points match par match et le total cumulé ; même écran pour soi (« Mes points »), accessible depuis le classement. Pas de courbe d'évolution du rang (il faudrait garder chaque classement).

Règle inchangée (05/12) : personne, super-admin compris, ne voit le contenu des pronos des autres avant le coup d'envoi.

Travail sur une branche, PR relue par Lucas avant fusion. Rien sur hub-dev avant fusion.
