# Plan — P2 : moteur de calcul des points et classement (proposition)

Statut : **décisions de Lucas prises (05/12/2026, section 4) ; prêt à coder dès la fusion de P1 (PR 1).**

## 1. Règles intégrées (décisions de Lucas, 05/12/2026, et règles du projet)

- **Score retenu : temps réglementaire uniquement** (`pronos.matches.home_score / away_score`). Prolongations et tirs au but ne comptent pas.
- **« Qui se qualifie ? »** : question bonus optionnelle sur un match à élimination directe, question libre à choix (les deux équipes), notée comme toute question libre.
- **Barème des questions de score** (concours) : score exact `points_exact` (3), bon résultat 1N2 `points_outcome` (1), bonus d'écart de buts `points_goal_diff` (0 par défaut), coefficient de phase `stage_multipliers[code]` (1 si absent).
- **Écart de buts : seulement sur une victoire** (bon vainqueur et bon écart, score non exact : 2-1 pour 3-2). Jamais sur un nul : 1-1 pour 2-2 = « bon résultat » seul.
- **Coefficients entiers uniquement** (≥ 1) : points = (points du prono) × coefficient, toujours entiers, sans arrondi. Contrainte ajoutée sur `contests.stage_multipliers` par la migration de P2.
- **Pas de coefficient sur « Qui se qualifie ? »** ni sur aucune question libre : elles valent `questions.points`.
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

## 2 bis. Contraintes héritées de P1 (révélation)

- Le moteur s'appuie sur `question_revealed` / `revealed_at` : seules les questions révélées et résolues (résultat officiel) sont notées.
- **P3 (fonctions admin)** : une fonction admin ne pourra **jamais déplacer `locks_at` d'une question déjà révélée** (`revealed_at` posé) ni la rouvrir ; refus explicite et test pgTAP. Le trigger `questions_keep_revealed` empêche déjà toute réouverture, la fonction devra en plus refuser la modification avec un message clair.
- Import de l'API sportive (P-API) : une correction de `kickoff_at` ou un passage en `reporte` après le coup d'envoi effectif ne rouvre rien (trigger `matches_persist_reveal`).

## 3. Tests pgTAP prévus (`61_pronos_points.test.sql`)

- Barème : exact, bon résultat, mauvais résultat, écart de buts sur une victoire (2-1 pour 3-2 : bonus), nul non exact (1-1 pour 2-2 : bon résultat seul, pas de bonus), coefficient entier de phase, coefficient refusé s'il n'est pas entier, « Qui se qualifie ? » sans coefficient, barème à 0.
- Questions libres : choix juste ou faux, oui/non, nombre avec ex aequo les plus proches, question annulée.
- Match reporté, annulé, sans résultat : non comptés ; résultat corrigé : points corrigés au recalcul suivant.
- 1-1 par défaut : créé seulement avec l'option, seulement pour les inscrits sans prono, jamais deux fois.
- Départage complet (points, exacts, bons résultats, date d'inscription) ; ancien participant : rang et points inchangés.
- Idempotence : deux recalculs = mêmes valeurs, journal.
- Isolation : un résultat du catalogue recalcule les concours des deux CSE sans mélanger les classements ; `standings` du CSE B invisible depuis A ; aucune écriture directe.

## 4. Décisions de Lucas (05/12/2026)

1. **Écart de buts : oui pour une victoire, non pour un nul.** 2-1 pronostiqué pour 3-2 : bon vainqueur, bon écart, bonus. Sur un nul l'écart vaut toujours 0 : trouver le nul suffirait à décrocher le bonus et les nuls rapporteraient plus que les victoires. 1-1 pour 2-2 : « bon résultat » uniquement (règle des concours courants).
2. **Coefficients entiers uniquement** : points toujours entiers, aucun arrondi à expliquer.
3. **Pas de coefficient sur « Qui se qualifie ? »** : bonus à part, simple.
