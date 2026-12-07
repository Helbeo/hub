# JARGO J2 — Ordinateur, résumé du CSE, comparaison, badges

## Ce qui est fait
- **Migration 18** (`20261218000018_jargo_resume.sql`) : aucune table ni politique nouvelle. Une fonction appelée par l'écran, `jargo.get_summary()` (authenticated), et trois fonctions internes non appelables (`jargo_private.score`, `day_summary`, `badges`).
  - `today` / `yesterday` : joueurs, parties finies, trouvé, perdu, répartition 1 à 6 essais, et pour l'appelant dont la partie est finie : rang parmi ceux qui ont trouvé, nombre d'autres joueurs ayant fini, % de ceux-ci battus (défaite = 7 essais, « mieux » = strictement moins d'essais).
  - `yesterday.solution` : mot de la veille (jour passé, déjà lisible par `jargo.solution`). `yesterday` = null s'il n'y a pas eu de mot hier.
  - `badges` : `[{code, count, last_day}]`, calculés à partir des parties (rien n'est stocké).
- **Confidentialité** : comptes et rangs seulement, CSE de l'appelant seulement, module actif ; jamais la solution du jour, jamais un mot essayé, jamais l'identité d'un autre joueur. Rien de plus que `jargo.games`, déjà lisible par les membres du CSE (statut et nombre d'essais).
- **Badges** (ceux demandés par Lucas) : Premier ! (premier du CSE à trouver), Du premier coup, Sur le fil (6e essai), Ce sera pour demain (pas trouvé), Haut du panier (mieux que 50 %), Top 10 % (mieux que 90 %). Les deux derniers : jours passés seulement (classement définitif) et au moins 3 autres joueurs ayant fini.
- **Écran** : sur ordinateur (`lg`, ≥ 1024 px), trois colonnes : à gauche le CSE (aujourd'hui, « Votre partie face au CSE » une fois finie, mot d'hier), au centre le jeu, à droite mes statistiques et mes badges (`EcranCse large`). Sur téléphone : le jeu d'abord, la comparaison dans la carte de fin, les panneaux dessous.
- Tests : `supabase/tests/72_jargo_resume.test.sql` (droits, agrégats, rangs, badges, isolation, départ d'un membre, module suspendu), `70_jargo` (liste fermée des fonctions : + `get_summary`), `tests/unit/jargo.test.ts` (lecture du résumé, phrases, badges).

## Badges supplémentaires (proposés, validés par Lucas le 07/12/2026)
- Coup double (2 essais), Seul au monde (seul du CSE à trouver, 3 joueurs au moins, jour passé), Lève-tôt (trouvé avant 8 h, heure de Paris), Séries de 3, 7 et 30 jours d'affilée avec le mot trouvé, Habitué / Fidèle / Légende (10, 50, 100 parties terminées).
- Affichage : badges obtenus d'abord, puis les autres grisés avec leur règle ; titre « Mes badges (n/15) ».

## Vérification manuelle (hub-dev, après fusion et migration 18)
1. Sur un ordinateur, ouvrir `demo-a.<domaine>/jargo` : trois colonnes (CSE à gauche, jeu au centre, statistiques et badges à droite).
2. Panneau « Aujourd'hui dans le CSE » : nombre de joueurs et nombre ayant trouvé.
3. Panneau « Le mot d'hier » : le mot de la veille (ou « Pas de mot hier »).
4. Finir la partie : à gauche, « Votre partie face au CSE » (rang, « mieux que X % », répartition du CSE avec votre barre en vert, badge gagné du jour).
5. À droite, les badges obtenus sont en vert avec leur nombre, les autres grisés avec leur règle.
6. Sur téléphone : même contenu sous le jeu ; la comparaison est dans la carte de fin.
