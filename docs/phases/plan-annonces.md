# Petites annonces — module `annonces`

Statut : **réalisé sur la branche, en attente de relecture de Lucas (PR)**. Les règles de la section 2 sont des choix par défaut à confirmer (section 7). Rien n'est appliqué sur hub-dev avant fusion.

## 1. Demande (Lucas, 09/12/2026)

> Je souhaite intégrer au HUB un espace petites annonces où les membres peuvent publier ce qu'ils vendent. Il faudrait qu'ils puissent soit créer une annonce de toutes pièces, soit copier l'URL d'une de leurs annonces Leboncoin, Vinted ou autre, et que les informations soient automatiquement récupérées. Ils doivent pouvoir gérer leurs annonces et partager l'URL à des collègues, soit d'une annonce directement, soit de leur « mur d'annonces » (trouver un nom plus convivial).

Nom proposé pour le « mur d'annonces » d'un membre : **« Ma vitrine »** (vu par un collègue : « La vitrine de Marie »). Le mur commun du CSE s'appelle simplement « Petites annonces ».

## 2. Règles (choix par défaut)

- Une annonce : **titre** (3 à 100), **prix** en euros (facultatif ; vide = « Prix non indiqué », 0 = « À donner »), **catégorie** (Maison et jardin, Mode, Enfants, Multimédia, Loisirs et sport, Véhicules, Autre), **description** (4 000 au plus), **lieu de remise** et **moyen de contact** facultatifs (« Teams, poste 1234 »), **lien de l'annonce d'origine** facultatif, **8 photos** au plus (la première sert de couverture).
- Visible de **tous les membres du CSE**, avec le nom du vendeur ; jamais d'un autre CSE, ni sans compte (un lien partagé ne montre rien hors du CSE).
- **États** : disponible, réservée, vendue. Le mur montre les annonces disponibles et réservées ; une annonce vendue quitte le mur et la vitrine vue par les collègues, reste dans « Ma vitrine » (section « Déjà vendues ») et peut être remise en vente.
- **Seul l'auteur** modifie son annonce et change son état. L'auteur la supprime ; **un admin du CSE** peut supprimer n'importe quelle annonce (modération, inscrite au journal).
- **Import depuis un lien** : l'application lit la page de l'annonce (côté serveur) et pré-remplit la fiche : titre, description, prix, photos (copiées dans le HUB). Le membre vérifie et publie. Ordre de lecture : données Leboncoin de la page, données structurées (JSON-LD « Product »), balises Open Graph, titre de la page. **Repli** si le site bloque la lecture (Leboncoin et Vinted protègent leurs pages contre les robots, souvent depuis les serveurs d'hébergement) : message clair, le lien est gardé dans la fiche, le titre est deviné d'après l'adresse quand elle le contient (Vinted), le reste se saisit à la main.
- Au plus **20 annonces publiées par membre sur 24 h** (anti-envoi en rafale).
- **Départ d'un membre** : ses annonces disparaissent, ses photos aussi.
- Pas de messagerie intégrée ni de paiement : la vente se fait entre collègues, en dehors du HUB (contact affiché si le vendeur l'a indiqué).

## 3. Modèle de données (migration 29 : `20261229000029_annonces.sql`)

Module du catalogue (`platform.modules` : `annonces`, « Petites annonces »), activé par CSE, sur le modèle de la Boîte à idées (migration 27).

- `annonces.listings` : `org_id`, `user_id` (vendeur, membre du **même CSE** par FK composite `(org_id, user_id)`, `on delete cascade`), `title`, `description`, `price_cents`, `category`, `location`, `contact`, `source_url` (http(s) seulement), `photos` (chemins, contrôlés par `annonces_private.photos_ok` : 8 au plus, sans doublon, tous dans le dossier du vendeur), `status`, `status_at`, dates.
- `annonces_private` (jamais exposé, aucun droit) : `my_org`, `listing_json`, `photos_ok`.
- Bucket Storage privé **`annonces-photos`** (JPEG, PNG, WebP ; 5 Mo) : `<org_id>/<user_id>/<uuid>.<ext>`.

## 4. Sécurité

- **Droits** : `anon` et `service_role` rien ; `authenticated` n'a que EXECUTE sur 5 fonctions ; **aucun droit direct sur la table** (RLS activée, aucune politique).
- **Fonctions pour `authenticated`** (security definer, `search_path` vide) — **exceptions voulues de l'advisor 0029**, liste fermée contrôlée par `83_annonces.test.sql` :
  - `annonces.list_listings(uuid)` : mur du CSE, ou vitrine d'un membre du CSE ;
  - `annonces.get_listing(uuid)` : une annonce du CSE ;
  - `annonces.save_listing(…)` : publier, ou modifier la sienne ; photos de son propre dossier **et réellement déposées** ;
  - `annonces.set_status(uuid, text)` : l'auteur ;
  - `annonces.delete_listing(uuid)` : l'auteur, ou un admin (journal : `annonces_delete`).
- **Storage** : lecture par les membres du CSE (module actif) ; dépôt par le membre dans **son** dossier ; suppression par le membre dans son dossier ou par un admin dans le dossier du CSE ; super-admins : lecture et suppression (suppression d'un client).
- **Import depuis un lien** (`src/lib/annonces-web.ts`) — protection contre les requêtes vers le réseau interne (SSRF) : http(s) seulement, ports 80/443, ni adresse IP ni nom local dans le lien ; résolution DNS contrôlée **à la connexion** (toute adresse privée, locale, de métadonnées d'hébergeur… est refusée) ; redirections suivies à la main et recontrôlées (4 au plus) ; 8 s au plus ; page 4 Mo et photo 5 Mo au plus ; photos vérifiées d'après leur contenu (JPEG, PNG, WebP ; jamais de SVG) ; aucun cookie ni identifiant envoyé.
- **Photos envoyées par le membre** : réduites dans le navigateur (1 600 px, JPEG : la position GPS des photos de téléphone disparaît), type vérifié d'après le contenu côté serveur.
- **Garde** : `exigerModule("annonces")` sur le layout et chaque page, `getModuleSession("annonces")` dans chaque action ; « Modifier » réservé à l'auteur (sinon « introuvable »).
- **Lectures applicatives** : uniquement par les fonctions de la base (aucune lecture directe de table) ; la base filtre sur le CSE de l'appelant.

## 5. Écrans

- **Accueil** : tuile **Petites annonces** (vert pomme, étiquette `Tag`, tokens `--mod-annonces-*`), après Sondages.
- **`/annonces`** : le mur du CSE (grille de cartes : photo, prix, titre, catégorie, vendeur), filtre par catégorie, boutons « Publier une annonce » et « Ma vitrine ».
- **`/annonces/nouvelle`** : encadré « Déjà en ligne sur Leboncoin, Vinted… ? » (coller le lien, « Récupérer l'annonce »), puis la fiche (photos, titre, prix, catégorie, description, lieu, contact, lien d'origine), « Publier l'annonce ».
- **`/annonces/[id]`** : photos (défilement), prix, état, description, vendeur (lien vers sa vitrine), lieu, contact, « Voir l'annonce sur Leboncoin » ; **« Partager l'annonce »** (partage du téléphone, ou lien copié et affiché). Pour l'auteur : « Modifier », « Marquer réservée », « Marquer vendue », « Remettre en vente », « Supprimer l'annonce ». Pour un admin : « Retirer l'annonce (modération) ».
- **`/annonces/[id]/modifier`** : la même fiche, pour l'auteur.
- **`/annonces/vitrine/[membre]`** : « Ma vitrine » / « La vitrine de Marie » : ses annonces en vente, **« Partager ma vitrine »** ; sur la sienne, aussi « Déjà vendues ».

## 6. Impact

- **Isolation entre CSE** : aucune donnée partagée ; testé dans les deux sens (mur, annonce, vitrine, modification, état, suppression, photos).
- **Migration de Kollex** : aucun impact (tables propres au HUB, rien ne touche `organizations` ni `memberships`).
- **Socle** : `platform.modules` gagne une ligne (`40_modules_purges` mis à jour). Retrait d'un membre (`/admin/membres`) et suppression d'un client (`admin.<domaine>`) retirent aussi les photos. `supabase/config.toml` expose `annonces` ; **sur hub-dev, ajouter `annonces` aux schémas exposés juste après avoir lancé la migration**.
- Pas de tâche pg_cron. Les photos déposées mais jamais publiées (formulaire abandonné) sont retirées au bout de 6 h, lors de la publication suivante du même membre.
- Seed local : Petites annonces activées sur demo-a (tests e2e 07, 08 et 19 : cinq tuiles).

## 7. À confirmer par Lucas

1. Nom : « Ma vitrine » pour le mur d'un membre (autres idées : « Mon étal », « Mon stand », « Mon vide-grenier »).
2. Annonces visibles de tout le CSE avec le nom du vendeur (pas de ciblage par site ou entité).
3. Une annonce vendue reste visible par son lien direct (avec « Vendue ») et dans « Ma vitrine » ; pas de suppression automatique au bout de N jours.
4. Modération : un admin du CSE peut supprimer toute annonce ; pas de validation avant publication ; pas de signalement par les collègues.
5. Catégories proposées (liste fixe ci-dessus).
6. Pas de messagerie : le collègue contacte le vendeur par le moyen indiqué (ou l'annuaire de l'entreprise).
7. Import : un site qui bloque la lecture (cas fréquent pour Leboncoin) donne une fiche pré-remplie avec le seul lien (et le titre pour Vinted). Contourner ces protections n'est pas prévu.

## 8. Tests

- `supabase/tests/83_annonces.test.sql` (116 contrôles) : listes fermées (tables, droits, fonctions), aucun accès direct, contraintes et clés composites, publication et ses refus, limite de 20 sur 24 h, mur, annonce, vitrine, auteur seul pour modifier et changer l'état, modération journalisée, photos (Storage : lecture, dépôt, suppression par dossier), isolation A/B, anon, compte sans CSE, super-admin, départ d'un membre, module suspendu ou non activé.
- `tests/unit/annonces.test.ts` (prix, saisie, photos, lecture des réponses), `tests/unit/annonces-import.test.ts` (liens acceptés, adresses IP interdites, pages Leboncoin, Vinted, Open Graph, page anti-robots, titre deviné), `modules.test.ts` (tuile, garde), `design-tokens.test.ts` (contrastes).
- `tests/e2e/21-annonces.spec.ts` : publication avec photo, partage du lien, ouverture par un collègue et vitrine, réservée, vendue, remise en vente, modification, suppression ; import (adresse interne refusée, repli) ; demo-b sans accès.

## 9. Vérification manuelle (Lucas, sur hub-dev, après fusion)

1. Supabase, projet **hub-dev** (pas Kollek-dev) → **SQL Editor** → coller le fichier `migrations-hub-dev/6-migration-29-annonces.sql` (fichiers du projet) → **Run**. Il crée le module, le schéma `annonces`, le bucket des photos, et active le module sur demo-a (dernière ligne, à retirer si besoin).
2. Puis **Project Settings → Data API → Exposed schemas** : ajouter `annonces` (pas `annonces_private`), **Save**.
3. Sur `demo-a.hub.bressia.fr`, connecté comme **membre** : la tuile **Petites annonces** (vert pomme) apparaît. L'ouvrir → **Publier une annonce** → ajouter une photo depuis le téléphone, titre « Poussette », prix 25, catégorie Enfants → **Publier l'annonce** : la page de l'annonce s'affiche.
4. **Partager l'annonce** : le lien est copié (ou le menu de partage du téléphone s'ouvre). L'ouvrir dans un autre navigateur, connecté avec un autre compte de demo-a : l'annonce s'affiche avec votre nom ; cliquer sur le nom : « La vitrine de … ».
5. **Marquer réservée** : la pastille « Réservée » apparaît sur le mur. **Marquer vendue** : l'annonce quitte le mur ; elle est dans **Ma vitrine** → « Déjà vendues ». **Partager ma vitrine** donne le lien de votre vitrine.
6. **Import** : **Publier une annonce** → coller le lien d'une de vos annonces Vinted ou Leboncoin → **Récupérer l'annonce**. Soit la fiche se remplit (titre, prix, description, photos), soit un message indique que le site a bloqué la lecture : le lien est gardé, complétez la fiche.
7. Avec un compte **admin** de demo-a, sur l'annonce d'un autre : **Retirer l'annonce (modération)** → confirmer.
8. Ouvrir `demo-b.hub.bressia.fr/annonces` (ou le lien d'une annonce de demo-a) avec un compte de demo-b : « Page introuvable ».
