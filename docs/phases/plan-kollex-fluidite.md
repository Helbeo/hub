# Kollex : onglets fluides (22/12/2026)

Demande de Lucas : « l'interface est très lente et pas fluide, les squelettes entre onglets se voient beaucoup ».

## Cause
- Le menu demandait bien à Next.js de préparer les onglets (`prefetch`), mais avec `partialPrefetching`, une lecture sans durée de vie n'est jamais préparée : seule la silhouette l'était. Chaque clic, même vers un onglet déjà vu, relisait donc tout.
- Avant le contenu, 3 lectures à la suite : CSE, adhésion, briques (environ 80 ms chacune sur hub-dev).
- Animations rejouées à chaque onglet : apparition jusqu'à 1 s, fondu des images déjà chargées, pulsation invisible sous chaque carte.

## Ce qui change
- **Écrans gardés dans le navigateur** : accueil, collection, classement, profil, échanges, joueurs, notifications passent en `"use cache: private"` (`VIE_ECRAN`). Ce cache vit dans la mémoire du navigateur, jamais sur le serveur d'une requête à l'autre : aucun partage entre joueurs ni entre CSE. La garde `exigerModule` reste dans chaque page.
- **Fraîcheur** (`EcranFrais`) : données de plus d'1 minute → affichées, puis relues sans silhouette. Après une action du joueur → l'ancien écran n'est jamais montré.
- **Nouvelle action du joueur** : si elle n'est pas suivie de `router.refresh()`, appeler `signalerModification()`.
- **Jamais gardés** : la pioche (sa première lecture fixe les paquets du jour) et l'ouverture d'un paquet.
- **Socle** (`src/lib/session.ts`) : CSE et compte lus en parallèle, briques lues avec l'adhésion (jointure, mêmes RLS) : 1 temps d'attente au lieu de 3, sur toutes les pages du HUB.
- **Compte à rebours** : l'heure du serveur la plus juste est gardée (`horloge`), un écran en mémoire ne le décale pas.
- **Animations** : apparition 240 ms, silhouette seulement après 200 ms, pas de fondu pour une image déjà chargée.
- **Images** : WebP seulement, versions réduites gardées 7 jours. Une carte remplacée à la même adresse peut donc mettre 7 jours à changer : changer le nom du fichier.

Aucune migration.

## Test manuel
1. `/kollex` : attendre 2 secondes, puis passer d'un onglet à l'autre. Le contenu apparaît aussitôt, sauf la pioche.
2. Ouvrir un paquet, revenir à l'accueil par le menu : le paquet est marqué ouvert, les cartes sont dans la collection.
3. Accepter un échange : la collection est à jour.
