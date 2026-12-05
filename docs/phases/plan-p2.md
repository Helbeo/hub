# Plan — P2 : moteur de calcul des points et classement (proposition)

Statut : **proposition, à valider par Lucas avant le code.** Dépend de P1 (PR 1) fusionnée.

## 1. Règles intégrées (décisions de Lucas, 05/12/2026, et règles du projet)

- **Score retenu : temps réglementaire uniquement** (`pronos.matches.home_score / away_score`). Prolongations et tirs au but ne comptent pas.
- **« Qui se qualifie ? »** : question bonus optionnelle sur un match à élimination directe, question libre à choix (les deux équipes), notée comme toute question libre.
- **Barème des questions de score** (concours) : score exact `points_exact` (3), bon résultat 1N2 `points_outcome` (1), bonus d'écart de buts `points_goal_diff` (0 par défaut), coefficient de phase `stage_multipliers[code]` (1 si absent).
- **Questions libres** : `questions.points` (3 par défaut) si bonne réponse ; « nombre » : tous les ex aequo les plus proches marquent, sans dégressivité.
- **Pas de prono = 0 point.** Prono par défaut 1-1 seulement si `default_score_enabled` (désactivé par défaut).
- **Match sans résultat officiel = non compté** ; match annulé ou reporté, question annulée : non comptés (points null), gérés par l'Éditeur ou l'admin.
- **Départage** : points, puis nombre de scores exacts, puis de bons résultats, puis date d'inscription (`participants.joined_at`, la plus ancienne devant).
- **Anciens participants** (user_id null) : gardent leurs points et leur rang, affichés « Ancien participant ».
- **Recalcul idempotent et journalisé.**

## 2. Ce qui sera construit

1. **`pronos_private.score_match_prediction(...)`** (immutable, pure) : points d'un prono de score à partir du barème, du coefficient et du résultat. Testée seule, cas par cas.
2. **`pronos_private.recompute_contest(p_contest uuid)`** (interne) : recalcule tous les points du concours à partir de zéro, n'écrit que les lignes qui changent, reconstruit le classement, journalise (nombre de pronos recalculés, durée) dans `platform.audit_log` (`pronos_recompute`). Deux passages de suite = aucun changement, une ligne de journal « 0 modifié ».
3. **`pronos.standings`** (classement en cache) : `contest_id`, `org_id`, `participant_id`, `points`, `exact_count`, `outcome_count`, `rank`, `computed_at` ; clés composites ; lecture : membres du CSE (RLS comme `participants`) ; écriture : moteur seulement. Les pages lisent cette table, jamais un calcul à la volée : les pics de trafic au coup d'envoi et aux résultats ne recalculent rien.
4. **File de recalcul** `pronos_private.recompute_queue` : un changement de résultat dans le catalogue (commun à tous les CSE) marque les concours concernés ; la tâche pg_cron **`pronos_recompute`** (toutes les minutes) les traite. Pas de recalcul synchrone pendant l'écriture d'un résultat.
5. **Prono par défaut 1-1** : la même tâche crée, au verrouillage, les pronos 1-1 (`is_default = true`) des participants inscrits sans prono, pour les concours qui ont l'option.
6. **Classement par service** : agrégé à la lecture depuis `standings` et `platform.memberships.entity_id` (anciens participants exclus de ce classement-là).

## 3. Tests pgTAP prévus (`61_pronos_points.test.sql`)

- Barème : exact, bon résultat, mauvais résultat, nul pronostiqué et nul réel non exact, écart de buts, coefficient de phase, barème à 0.
- Questions libres : choix juste ou faux, oui/non, nombre avec ex aequo les plus proches, question annulée.
- Match reporté, annulé, sans résultat : non comptés ; résultat corrigé : points corrigés au recalcul suivant.
- 1-1 par défaut : créé seulement avec l'option, seulement pour les inscrits sans prono, jamais deux fois.
- Départage complet (points, exacts, bons résultats, date d'inscription) ; ancien participant : rang et points inchangés.
- Idempotence : deux recalculs = mêmes valeurs, journal.
- Isolation : un résultat du catalogue recalcule les concours des deux CSE sans mélanger les classements ; `standings` du CSE B invisible depuis A ; aucune écriture directe.

## 4. Décisions à prendre avant le code

1. **Écart de buts** : bonus seulement si le résultat 1N2 est bon et l'écart exact, mais pas le score (ex. prono 2-1, réel 3-2) ? Et pour un nul non exact (prono 1-1, réel 2-2) ? Proposition : oui dans les deux cas.
2. **Coefficients de phase** : entiers seulement (×2, ×3), ou décimaux (×1,5) avec arrondi ? Proposition : entiers seulement, plus lisible pour les salariés.
3. **Le coefficient s'applique-t-il aux questions « Qui se qualifie ? »** ? Proposition : non, elles ont leurs propres points.
