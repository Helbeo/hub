# JARGO J3 — Badges : déblocage mis en avant, nouveau design

Demande de Lucas (09/12/2026) : « Mettre plus en avant qu'un badge a été débloqué et les rendre plus jolis. »
Aucune migration : les badges restent calculés par `jargo.get_summary()` (migration 18).

## Ce qui est fait
- **Médailles** (`src/components/jargo/badges-jargo.tsx`) : chaque badge devient une médaille ronde en dégradé, avec anneau et reflet. Une couleur par famille (tokens `--jg-badge-*`, `src/styles/design-tokens.css`) :
  or = exploits du jour (Premier !, Du premier coup, Coup double, Sur le fil, Lève-tôt) ; violet = classement (Haut du panier, Top 10 %, Seul au monde) ; flamme = séries ; vert = parties jouées ; bleu ardoise = Ce sera pour demain.
  Séries et parties jouées : 1 à 3 étoiles de palier. Obtenu plusieurs fois : pastille « ×4 ». Pas encore obtenu : médaille grise en pointillés avec un cadenas.
- **Panneau « Mes badges »** : progression (« 5 sur 15 débloqués », barre), puis grille de médailles (3 colonnes ; 5 sur tablette), obtenues d'abord. Étiquette « Nouveau » sous un badge gagné aujourd'hui. Toucher un badge ouvre sa fiche (grande médaille, règle, nombre de fois, dernière date).
- **Célébration** : fenêtre « Nouveau badge » avec la médaille qui apparaît en tournant, halo de rayons, confettis, nom et règle du badge ; plusieurs badges → liste animée. Bouton « Super ! » (ou Échap, ou clic à côté).
  - En fin de partie : la célébration s'ouvre d'abord, puis les statistiques.
  - À l'arrivée sur le jeu : badges obtenus depuis la dernière visite (ex. « Haut du panier », attribué le lendemain).
  - Un badge n'est célébré qu'une fois : le navigateur retient ce qui a été montré (`localStorage` `jargo:badges-vus`, nombre d'obtentions par badge, aucune donnée personnelle). Première visite avec ce navigateur : on retient l'existant sans célébrer (pas d'avalanche pour les joueurs qui ont déjà des badges). Autre appareil : la célébration peut y revenir une fois.
  - Animations réduites (pas de confettis ni de rotation) si le système le demande (`prefers-reduced-motion`).
- **Fin de partie** : « Badge gagné aujourd'hui » en petites médailles, au lieu de pastilles vertes.
- Tests unitaires : `badgesACelebrer`, `lireBadgesVus` (`tests/unit/jargo.test.ts`), contraste de l'icône blanche sur chaque teinte (≥ 3:1, `tests/unit/design-tokens.test.ts`).

## Isolation et Kollex
Rien ne change côté base ni droits : affichage seulement, à partir des données déjà renvoyées au joueur. La mémoire du navigateur est propre au sous-domaine du CSE.

## Vérification manuelle (hub-dev, après fusion ; pas de migration)
1. Ouvrir `demo-a.<domaine>/jargo` : à droite (ordinateur) ou en bas (téléphone), « Mes badges » en médailles colorées, les autres grisées avec un cadenas.
2. Toucher une médaille : sa fiche s'ouvre (règle, nombre de fois).
3. Première ouverture après la mise en ligne : aucune célébration (vos badges actuels sont retenus).
4. Finir la partie du jour en gagnant un badge (ex. Premier !, Coup double) : la fenêtre « Nouveau badge » s'ouvre avec confettis ; « Super ! » ouvre ensuite les statistiques.
5. Recharger la page : pas de nouvelle célébration. Le badge porte « Nouveau » dans le panneau, et la carte de fin le montre en petite médaille.
6. Le lendemain, si « Haut du panier » ou « Top 10 % » a été attribué : la célébration s'ouvre à l'arrivée.
