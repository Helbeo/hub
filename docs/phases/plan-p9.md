# Plan — P9 : PRONOS sur ordinateur (à l'instar de JARGO)

Statut : **codé, PR à relire.** Aucune migration, aucune nouvelle lecture en base.

## 1. Demande

Lucas (07/12/2026) : « À l'instar de Jargo, fais en sorte que sur PC l'affichage ne soit pas si "mobile" et tu peux ajouter du contenu à afficher. »

## 2. Mise en page

- Cadre salarié en `EcranCse large` (comme JARGO J2) : sur ordinateur (`lg`, ≥ 1024 px), la carte prend la largeur de l'en-tête au lieu d'une colonne de téléphone. Silhouette de chargement à la même largeur (`EcranChargement large`).
- `src/components/pronos/mise-en-page.tsx` : en-tête sur toute la largeur, puis deux colonnes (contenu à gauche, panneau latéral de 22 rem à droite, qui reste visible au défilement).
- Téléphone inchangé : les colonnes s'effacent (`display: contents`) et chaque bloc garde sa place d'avant (`max-lg:order-*`). Les encarts propres à l'ordinateur sont cachés (`hidden lg:flex`). Vérifié en comparant les captures téléphone avant et après (seules les heures diffèrent).

## 3. Contenu ajouté sur ordinateur (calculé sur les lectures déjà faites)

| Écran | Gauche | Droite |
|---|---|---|
| `/pronos` | À pronostiquer (avec le nom du concours), concours en cours et terminés | **Mon bilan** (concours joués, pronos enregistrés, points au total, meilleur rang), **Prochains coups d'envoi** (mon prono ou « À faire »), liens |
| `/pronos/[concours]` | Questions à pronostiquer (deux par ligne sur très grand écran), pronostics clos | **Ma participation** (rang, points, scores exacts, bons résultats, pronos comptés, prochaine clôture), classement, mes ligues |
| Classement complet | Tableau | **Ma position** (écart avec la tête et avec le participant devant), **Podium**, **Comment on départage** |
| Fiche participant | Historique | Résumé, **En détail** (bons résultats, pronos comptés, part des pronos qui rapportent, meilleur coup) |
| Pronos des autres | Par participant | Répartition, nombre de pronos et de scores exacts |
| Ligue | Tableau | **Ma position dans la ligue**, **Podium** |

Rien de nouveau n'est montré sur les pronos des autres : mêmes données, mêmes règles de révélation (au coup d'envoi).

## 4. Tests

`tests/e2e/14-pronos-bureau.spec.ts` : écrans salarié en 1440 × 900 (panneau latéral et encarts visibles, contraste), captures `playwright-captures/bureau/` ; au format téléphone, les encarts restent cachés.

## 5. À remonter dans le socle HUB

La mise en page « en-tête + deux colonnes sur ordinateur, ordre de téléphone conservé » (`Colonnes`, `Principal`, `Lateral`, `Encart`, `Chiffres`) sert aussi à JARGO et servira aux prochains modules : à déplacer dans `src/components/` du socle (à côté d'`EcranCse`) lors d'une tâche HUB.
