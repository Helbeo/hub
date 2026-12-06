# Plan — P3 : fonctions admin du concours

Statut : **codé (migration 11, `62_pronos_admin.test.sql`), PR à relire.** Décisions de Lucas : section 1.

## 1. Décisions de Lucas (06/12/2026)

1. **Barème figé dès l'ouverture.** Points, coefficients de phase et option 1-1 ne se modifient qu'en brouillon : les participants ont accepté un règlement qui les décrit. Le titre et les dates restent modifiables tant que le concours n'est pas terminé.
2. **Toutes les rencontres ajoutées automatiquement** à la création d'un concours sur une compétition (phases finales comprises, sauf les matchs annulés au catalogue), par ordre de coup d'envoi. Retirer une rencontre = l'annuler : elle reste en base, et la synchronisation ne la remet pas. `sync_contest_matches` ajoute les rencontres arrivées au catalogue depuis.
3. **Exclusion réversible** : un participant exclu (hors classement, saisie refusée) peut être réintégré et retrouve ses points au recalcul suivant.

## 2. Règles héritées

- **Question révélée intouchable** (plan-p2, 2 bis) : ni date de verrouillage, ni libellé, ni points ; refus « Question déjà révélée : elle ne peut plus être modifiée. ». Le trigger `questions_keep_revealed` empêchait déjà toute réouverture.
- **Résolution après verrouillage seulement** : résoudre une question libre avant sa clôture révélerait la réponse et les pronostics avant l'heure. Rappeler la fonction corrige la réponse ; la correction est journalisée avec l'ancienne réponse, le moteur recalcule.
- **« Qui se qualifie ? »** : question à choix (les deux équipes du catalogue), 3 points par défaut, sans coefficient, sur un match à élimination directe dont l'affiche est connue et qui n'a pas commencé. Nouvelle colonne `questions.about_match_id` : la clôture suit le coup d'envoi même si le match est déplacé (trigger `matches_sync_qualifier_locks`, jamais sur une question révélée), et un match qui n'est plus « prevu » (reporté…) ferme la saisie sans révéler, comme une question de score (`question_closed` complétée).
- **Questions de match** : elles suivent le catalogue (date, résultat) ; l'admin ne peut que les annuler.

## 3. Fonctions (schéma `pronos`, appelables par un compte connecté, admin du CSE vérifié dans chaque fonction)

| Fonction | Rôle |
|---|---|
| `create_contest(kind, title, competition_id, closes_at, resolves_at)` | Concours en brouillon ; sur une compétition : toutes les rencontres en questions. Clôture par défaut : fin de la compétition. |
| `sync_contest_matches(contest)` | Ajoute les rencontres arrivées au catalogue (jamais celles annulées dans le concours). |
| `update_contest(contest, …)` | Titre, dates ; barème en brouillon seulement (coefficients : entiers 1 à 10, phases de la compétition). |
| `publish_rules(contest, body)` | Nouvelle version du règlement (les participants l'acceptent de nouveau au prono suivant). |
| `set_contest_status(contest, status)` | brouillon → ouvert (règlement et au moins une question requis) → terminé. Jamais en arrière. |
| `add_question(contest, kind, label, locks_at, points, choices)` | Question libre : choix (2 à 50 réponses distinctes), oui/non, nombre, score hors catalogue. Verrouillage dans le futur, avant la clôture. |
| `add_qualifier_question(contest, match, points)` | « Qui se qualifie ? » (section 2). |
| `update_question(question, label, locks_at, points)` | Question libre ouverte et non révélée seulement. |
| `resolve_question(question, réponse)` | Bonne réponse d'une question libre verrouillée ; rappel = correction. |
| `cancel_question(question, cancel)` | Annule (ne compte plus) ; rétablir : en brouillon seulement. |
| `delete_question(question)` | Question libre sans aucun pronostic. |
| `set_participant_excluded(participant, excluded)` | Exclure ou réintégrer ; pas un ancien participant (anonymisé). |

Toutes : PRONOS actif pour le CSE (« Module indisponible. »), lignes du CSE de l'appelant seulement (un identifiant d'un autre CSE donne « introuvable », comme un identifiant inexistant), concours terminé figé, action journalisée (`platform.audit_log`, actions `pronos_*`).

**Exceptions advisor 0029 (security definer appelable par `authenticated`)**, listées nommément et contrôlées par `60_pronos` et `62_pronos_admin` : `save_prediction`, `question_prediction_counts` (P1) et les 12 fonctions ci-dessus. Les aides internes (`admin_org`, `admin_contest`, `admin_question`, `add_match_questions`, `check_locks_at`, `matches_sync_qualifier_locks`) restent fermées.

Hors P3 : saisie manuelle des résultats du catalogue par l'Éditeur (super-admin), à faire avec l'import de l'API sportive ; rôle « animateur » (socle, besoin 1 de `besoins-socle-pronos.md`).

## 4. Réalisé

- **Migration 11** `20261211000011_pronos_admin.sql` : colonne `about_match_id`, `question_closed` complétée, trigger de clôture de « Qui se qualifie ? », 6 aides internes, 12 fonctions admin, droits.
- **pgTAP** `62_pronos_admin.test.sql` : 118 contrôles (droits et liste fermée, création et rencontres, barème figé, règlement, statuts, synchronisation, questions libres, « Qui se qualifie ? » et match déplacé ou reporté, question révélée intouchable, résolution et correction, annulation, suppression, exclusion et réintégration, ancien participant, isolation entre CSE, module suspendu, concours terminé). `60_pronos` : liste fermée mise à jour. Total : 881 contrôles, verts en local.
- **Contre-épreuves** (règle cassée exprès → au moins un test échoue) : contrôle « question révélée » retiré (4 échecs), résolution avant verrouillage (1), filtre du CSE de l'appelant (4), barème figé (3), contrôle admin (2), trigger de clôture de « Qui se qualifie ? » (1).

## 5. Vérification manuelle (Lucas)

1. Sur la PR, onglet **Checks** : CI verte.
2. Dans **Files changed**, `supabase/tests/62_pronos_admin.test.sql` : chaque contrôle porte en clair la règle vérifiée et le message attendu (ex. « révélée : locks_at ne se déplace plus »).
3. Après fusion, je te prépare le script de la migration 11 à coller dans le SQL Editor de hub-dev, puis je vérifie en lecture seule.

## 6. Suite

P4 : écrans salarié (accueil « à faire », saisie − / +, fenêtre « Je participe », classement), puis écrans admin branchés sur ces fonctions.
