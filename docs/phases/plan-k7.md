# Plan K7 — Recette de Kollex dans le HUB

Statut : **en relecture (22/12/2026)**. Rien sur hub-dev avant fusion (aucune migration dans cette étape).

Demande : « oui » de Lucas du 22/12/2026 (étape K7 du plan d'ensemble https://claude.ai/artifact/9t2N545tsaWBhJt5YHgVd8). Son accord porte sur K7 seulement : la fermeture de kollex.fr (K8) et la suppression de kollek-dev (K9) attendent un nouvel accord.

## 1. Comparaison des tests

Les 46 scénarios e2e de Kollex ont été comparés aux tests du HUB (pgTAP 90 à 94, Playwright 25 à 29). Déjà couverts : accueil, paquet du jour, collection, joueurs, classements, profil, échanges, pioche, lots, écrans d'admin, cadeaux, tickets d'or, badges, journal, départ d'un salarié (pgTAP). Le gain et la réclamation d'un ticket d'or restent couverts par pgTAP (il faut forcer le taux, ce que les tests e2e du HUB ne font pas).

Manquaient, ajoutés ici :

- **`30-kollex-ouverture`** (repris de `18-ouverture` de Kollex) : geste ondulé (le bord déchiré suit le tracé, aucune carte trahie avant son tour), gestes refusés (départ au milieu, sortie du couloir, arrêt à 60 %), rechargement pendant l'ouverture (même paquet, aucun second tirage), « Passer » à chaque phase, clavier (Espace maintenu), animations réduites.
- **`31-kollex-cloisonnement`** (repris de `05-cloisonnement` de Kollex) : un membre de demo-a parcourt les écrans du jeu ; ni à l'écran ni dans les réponses réseau : aucune donnée de demo-b, aucun réglage caché du tirage (rattrapage, taux du ticket d'or, god pack), aucun nom de badge secret non obtenu.

## 2. Seed local

8 paquets bonus pour `admin2@demo-a.test` (offerts par l'admin, 30 jours) : chaque test d'ouverture en ouvre un sans toucher aux paquets du jour des autres tests.

## 3. Recette manuelle

Document de recette pour Lucas et Antoine, sur demo-a de hub-dev (comptes du script de démo du HUB) : lien dans le fil du projet.

## 4. Retours de recette de Lucas (22/12/2026)

- **Chargement de Kollex** : la silhouette affichée était celle de JARGO (grille et clavier). Nouvelle forme `kollex` dans `src/components/squelette.tsx` (salutation, paquet scellé, bouton, quêtes) ; collection, profil et fiche d'un joueur prennent la forme liste. Contrôle : `tests/unit/kollex-squelette.test.ts`.
- **« Ton CSE prépare le jeu »** chez un client neuf : normal, le jeu n'est pas lancé. Le message reste pour les membres ; l'admin voit « Lancez d'abord le jeu » et « Commencer la visite », qui ouvre une visite guidée de la page de lancement (`?visite=1` : page, vérifications, catalogue, invitations, bouton de lancement). Même aspect que la visite de l'administration ; rien n'est retenu en base. Seed : nouveau CSE `demo-c` (Kollex actif, jeu non lancé, un admin et un membre). Test : `32-kollex-attente`.
- **Tableau de bord `/kollex/admin`** refait (« moche et pas moderne ») : bandeau d'état avec l'appel au lancement, chiffres clés, cartes tirables par rareté, accès en cartes à chaque écran de gestion, dernières actions du journal.
