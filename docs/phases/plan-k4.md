# Plan — K4 : écrans des joueurs Kollex dans le HUB

Statut : **K4a (PR 51), K4b (PR 52) et K4c en relecture (21/12/2026)**. Rien sur hub-dev avant fusion.

Demande : « oui » de Lucas du 21/12/2026 pour lancer K4 après K3 (catalogue copié). Plan d'ensemble : https://claude.ai/artifact/9t2N545tsaWBhJt5YHgVd8 (étape K4 : « Pages du jeu sous `/kollex` dans la nouvelle DA, ouverture du paquet, sons »). DA « Écrin clair » validée le 13/12 sur maquettes : https://claude.ai/artifact/DRFoQJvmyFUjzbqSReWKcs

## 1. Principe

Les écrans joueur de Kollex (dépôt `Helbeo/kollek`, `src/app/(joueur)`, lu sans y écrire) sont repris dans le HUB sous `<cse>.<domaine>/kollex`, branchés sur les fonctions K2 (`supabase.schema("kollex").rpc(...)`).

- **Garde** : `exigerModule("kollex")` dans le layout, chaque page et chaque action (règle des modules). La base vérifie encore (`kollex_private.me()`).
- **Session** : celle du HUB (`session.membership`). Plus de rôle « joueur » : l'admin du CSE joue (décision du 13/12). Pages Kollex `/login`, `/join`, `/acces`, `/auth/callback` non reprises.
- **Lectures** : par les fonctions K2 (`get_today`, `get_pack`, `get_collection`…). Les lectures directes de tables filtrent sur `org_id` du CSE de la session (règle de CLAUDE.md) ; seule exception nommée : `kollex.rarities` (barème commun à tous les CSE, sans `org_id`).
- **Images** : bucket public `kollex-catalogue` (catalogue copié en K3), lots du ticket d'or dans `kollex-tickets-or` (lien temporaire).
- **Cache** : pas de cache « par joueur » de Kollex (retouche 10) : pages dynamiques sous `Suspense`, comme les autres modules du HUB.
- **Sons** : fichiers de Kollex copiés dans `public/kollex/audio/` ; son coupé par défaut (bouton), comme dans Kollex.

## 2. DA « Écrin clair »

Cadre clair du HUB (`CadreHub`, fond menthe très clair), en-tête : retour à l'accueil du HUB, nom du CSE, « Kollex ». Halo or léger en haut des écrans joueur. Bouton principal à la couleur du CSE (un par écran). Or de la tuile (`--mod-kollex`) pour les éléments du jeu (onglet actif, jauges, jetons) ; texte or `#8A6514`. Pastilles de rareté en tons foncés (≥ 5:1 sur blanc) : Commune `#5B6170`, Peu commune `#14774A`, Rare `#2357C8`, Épique `#7A3FD1`, Légendaire `#8A6514`. Ouverture du paquet : scène sombre inchangée. Tokens du jeu sous `[data-module="kollex"]` (`src/styles/design-tokens.css`), comme JARGO.

## 3. Découpage (une PR par lot, relue par Lucas)

| Lot | Écrans |
|---|---|
| **K4a** Accueil et paquet | cadre et navigation, écran d'attente (jeu pas lancé), accueil du jour (paquet du jour, paquets bonus, quêtes, jetons, raccourci pioche, podium du mois, trouvailles des collègues, ma collection en bref), ouverture du paquet (déchirure, révélation, sons, ticket d'or), récapitulatif d'un paquet, échange de 7 jetons, pop-up des badges |
| **K4b** Collection et classements | collection (classeur, fiche d'une carte), joueurs du CSE et profil d'un collègue, classements (général, du mois), mon profil (badges, série), notifications (cloche, temps réel) |
| **K4c** Échanges, pioche, lots | échanges (proposer, répondre, annuler), pioche miracle, mes lots (ticket d'or gagné, réclamation) |

Tant que K6 n'est pas fait, la tuile Kollex de l'accueil ouvre encore `<cse>.kollex.fr` : les écrans se testent en tapant `/kollex` dans l'adresse.

## 4. Données de démo (local et CI)

`supabase/seed.sql` : sur demo-a, collection de base, 15 cartes « du CSE » (`CSE-001` à `CSE-015`, toutes raretés, sans image) et jeu lancé. Pas de carte du catalogue dans le seed : les tests pgTAP en créent les leurs et le catalogue entrerait dans leurs tirages. Sur hub-dev, la collection de base et le lancement viendront de K5 (admin) et K6 (activation).

## 5. Impact

- Isolation : chaque écran lit le CSE résolu par le proxy ; les fonctions K2 vérifient le CSE et le module ; aucune lecture sans filtre `org_id` hors exception nommée (contrôlé par `tests/unit/lectures-cse.test.ts`).
- Migration future de Kollex : aucune (le schéma ne change pas).
- Aucun effet sur kollex.fr ni kollek-dev.

## 6. Tests

- Playwright `25-kollex-accueil.spec.ts` (K4a) : attente puis accueil, ouverture du paquet (son coupé, animation réduite), récapitulatif, revisite (pas de second tirage), contraste.
- Unitaires : règles des modules (pages kollex gardées), lectures filtrées.

## K4b : écarts avec Kollex (21/12/2026)

- **Notifications sans temps réel** : le cookie de session du HUB est httpOnly (CLAUDE.md), le navigateur n'a pas de jeton pour Supabase Realtime. Le nombre de non lues est recalculé par le serveur (layout), et baisse aussitôt quand on marque des notifications lues. Une notification arrivée pendant qu'on joue apparaît au prochain rechargement.
- **Nom du joueur** : celui du HUB (`platform.memberships.display_name`), affiché sans bouton « modifier » ; pas de bouton « se déconnecter » dans Kollex (déconnexion du HUB).
- **Badges de mon profil** : badges de la plateforme (sans `org_id`, exception nommée dans `tests/unit/lectures-cse.test.ts`) et badges du CSE, lus séparément.
- **Notifications d'admin** (lot réclamé, lot terminé) : sans lien jusqu'à K5. « Mes lots » et « Proposer un échange » : K4c.

## K4c : notes (21/12/2026)

- Échanges : onglet du menu et icône du bandeau seulement si le CSE les a ouverts (`get_trade_status`) ; « Proposer un échange » sur la fiche d'un collègue ; identifiants vérifiés (UUID) avant d'appeler la base.
- Seed local : une Commune offerte à l'admin (CSE-001) et au membre (CSE-002) de demo-a, pour un échange certain dans `tests/e2e/27-kollex-echanges.spec.ts`. Les règles fines restent testées en base (pgTAP, K2).
- Mes lots : lecture de `gold_ticket_wins` filtrée sur le CSE et le compte de la session ; images par lien temporaire (bucket `kollex-tickets-or`).
